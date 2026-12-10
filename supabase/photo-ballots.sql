begin;

alter table public.events add column simple_ballot boolean not null default false;

create or replace function public.admin_upsert_event(p_session text,p_event jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare entry jsonb; new_categories jsonb := p_event->'categories'; new_tags jsonb := p_event->'tags';
begin
  perform admin_check(p_session);
  if char_length(btrim(coalesce(p_event->>'name',''))) not between 1 and 100
    or char_length(coalesce(p_event->>'join_code','')) > 80
    or (p_event ? 'simple_ballot' and jsonb_typeof(p_event->'simple_ballot') <> 'boolean')
    or jsonb_typeof(new_categories) is distinct from 'array' or jsonb_typeof(new_tags) is distinct from 'array'
  then raise exception 'invalid_settings'; end if;
  if jsonb_array_length(new_categories) <> 6 or jsonb_array_length(new_tags) > 40
    or (select count(distinct c->>'key') from jsonb_array_elements(new_categories) c) <> 6
    or (select count(distinct t) from jsonb_array_elements(new_tags) t) <> jsonb_array_length(new_tags)
  then raise exception 'invalid_settings'; end if;
  for entry in select * from jsonb_array_elements(new_categories) loop
    if entry->>'key' is null or entry->>'key' not in ('look','aroma','taste','finish','christmas','overall')
      or char_length(btrim(coalesce(entry->>'label',''))) not between 1 and 50
      or jsonb_typeof(entry->'enabled') is distinct from 'boolean'
    then raise exception 'invalid_settings'; end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(new_tags) t where jsonb_typeof(t)<>'string'
    or char_length(btrim(t#>>'{}')) not between 1 and 40)
  then raise exception 'invalid_settings'; end if;
  update events set name=btrim(p_event->>'name'),join_code=nullif(btrim(p_event->>'join_code'),''),
    categories=new_categories,tags=new_tags,
    simple_ballot=coalesce((p_event->>'simple_ballot')::boolean,simple_ballot) where id=b_active();
end;
$$;

create or replace function public.get_state(p_token text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev events; guest participants;
begin
  select p.* into guest from participants p join events e on e.id = p.event_id
    where e.is_active and p.secret_token = encode(digest(p_token, 'sha256'), 'hex');
  if not found then raise exception 'invalid_token'; end if;
  select * into ev from events where id = guest.event_id;
  update participants set last_seen_at = now() where id = guest.id;
  return jsonb_build_object(
    'event', jsonb_build_object('id', ev.id, 'name', ev.name, 'phase', ev.phase,
      'active_beer_id', ev.active_beer_id, 'simple_ballot', ev.simple_ballot, 'categories',
      coalesce((select jsonb_agg(c.value order by c.ordinality)
        from jsonb_array_elements(ev.categories) with ordinality c(value, ordinality)
        where c.value->'enabled' = 'true'::jsonb), '[]'::jsonb), 'tags', ev.tags),
    'participant', jsonb_build_object('id', guest.id, 'name', guest.name, 'avatar', guest.avatar),
    'general_questions_open',ev.general_questions_open,
    'participant_count', (select count(*) from participants where event_id = ev.id),
    'beers', coalesce((select jsonb_agg(
      jsonb_build_object('id', b.id, 'position', b.position, 'name', b.name, 'brewery', b.brewery,
        'style', b.style, 'abv', b.abv, 'image_url', b.image_url, 'voting_open', b.voting_open)
      order by b.position) from beers b where b.event_id = ev.id), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(
      jsonb_build_object('beer_id', r.beer_id, 'scores', r.scores, 'tags', r.tags, 'comment', r.comment))
      from ratings r where r.participant_id = guest.id), '[]'::jsonb),
    'questions', coalesce((select jsonb_agg(
      jsonb_build_object('id', q.id, 'beer_id', q.beer_id, 'type', q.type, 'prompt', q.prompt, 'options', q.options)
      order by q.position, q.id) from questions q where q.event_id = ev.id and q.is_open
        and ev.phase = 'tasting' and ((ev.general_questions_open and q.beer_id is null)
          or (not ev.general_questions_open and (ev.simple_ballot or q.beer_id = ev.active_beer_id)
            and exists(select 1 from beers b where b.id=q.beer_id and b.voting_open)))), '[]'::jsonb),
    'answers', coalesce((select jsonb_agg(
      jsonb_build_object('question_id', a.question_id, 'option_index', a.option_index,
        'number_value', a.number_value, 'bool_value', a.bool_value)) from answers a
      where a.participant_id = guest.id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_rating(
  p_token text, p_beer_id uuid, p_scores jsonb, p_tags text[], p_comment text
) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev events; guest uuid; beer beers; entry record;
begin
  select e.* into ev from events e join participants p on p.event_id = e.id where e.is_active
    and p.secret_token = encode(digest(p_token, 'sha256'), 'hex') for share of e;
  if not found then raise exception 'invalid_token'; end if;
  select id into guest from participants where event_id = ev.id and secret_token = encode(digest(p_token, 'sha256'), 'hex');
  if not found then raise exception 'invalid_token'; end if;
  select * into beer from beers where event_id = ev.id and id = p_beer_id for share;
  if not found then raise exception 'beer_unavailable'; end if;
  if ev.phase <> 'tasting' or not beer.voting_open or
    (not ev.simple_ballot and p_beer_id is distinct from ev.active_beer_id and not exists (
      select 1 from beers active where active.id = ev.active_beer_id
        and active.event_id = ev.id and active.position > beer.position
    )) then raise exception 'beer_closed'; end if;
  if jsonb_typeof(p_scores) is distinct from 'object' then raise exception 'invalid_rating'; end if;
  for entry in select * from jsonb_each(p_scores) loop
    if jsonb_typeof(entry.value) <> 'number' or entry.value::text !~ '^[1-5]$'
      or not exists (select 1 from jsonb_array_elements(ev.categories) c
        where c->>'key' = entry.key and c->'enabled' = 'true'::jsonb)
    then raise exception 'invalid_rating'; end if;
  end loop;
  if p_tags is null or cardinality(p_tags) > jsonb_array_length(ev.tags)
    or exists (select 1 from unnest(p_tags) t where t is null or not (ev.tags ? t))
    or cardinality(p_tags) <> (select count(distinct tag) from unnest(p_tags) tag)
    or char_length(coalesce(p_comment, '')) > 140
  then raise exception 'invalid_rating'; end if;
  insert into ratings(beer_id, participant_id, scores, tags, comment)
  values (p_beer_id, guest, p_scores, p_tags, nullif(btrim(p_comment), ''))
  on conflict (beer_id, participant_id) do update
    set scores = case when ev.simple_ballot then ratings.scores || excluded.scores else excluded.scores end, tags = excluded.tags, comment = excluded.comment, updated_at = now();
  update participants set last_seen_at = now() where id = guest;
end;
$$;

create or replace function public.save_answer(p_token text,p_question_id uuid,p_option int,p_number numeric,p_bool boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev events; guest uuid; q questions;
begin
  select e.* into ev from events e join participants p on p.event_id=e.id
    where e.is_active and p.secret_token=encode(digest(p_token,'sha256'),'hex') for share of e;
  if not found then raise exception 'invalid_token'; end if;
  select id into guest from participants where event_id=ev.id and secret_token=encode(digest(p_token,'sha256'),'hex');
  if guest is null then raise exception 'invalid_token'; end if;
  select * into q from questions where id=p_question_id and event_id=ev.id for share;
  if not found or not q.is_open or ev.phase <> 'tasting'
    or (q.beer_id is null and not ev.general_questions_open)
    or (q.beer_id is not null and (ev.general_questions_open or (not ev.simple_ballot and ev.active_beer_id is distinct from q.beer_id)
      or not exists(select 1 from beers where id=q.beer_id and event_id=ev.id and voting_open)))
  then raise exception 'question_closed'; end if;
  if not ((q.type='multiple_choice' and p_option is not null and p_option >= 0
      and p_option < coalesce(jsonb_array_length(q.options),0) and p_number is null and p_bool is null)
    or (q.type='numeric' and p_number is not null and abs(p_number)<=1e12 and p_option is null and p_bool is null)
    or (q.type='boolean' and p_bool is not null and p_option is null and p_number is null))
  then raise exception 'invalid_answer'; end if;
  insert into answers(question_id,participant_id,option_index,number_value,bool_value)
    values(q.id,guest,p_option,p_number,p_bool)
    on conflict(question_id,participant_id) do update set option_index=excluded.option_index,
      number_value=excluded.number_value,bool_value=excluded.bool_value,updated_at=now();
end;
$$;

commit;
