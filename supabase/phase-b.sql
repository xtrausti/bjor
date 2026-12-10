begin;

alter table public.events add column general_questions_open boolean not null default false;
create table public.quiz_summaries (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  points int not null check (points >= 0),
  rank int not null check (rank > 0)
);
alter table public.quiz_summaries enable row level security;
revoke all on public.quiz_summaries from anon, authenticated;

create function public.b_active() returns uuid
language sql stable security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$ select id from events where is_active $$;

create function public.admin_get_all(p_session text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active();
begin
  perform admin_check(p_session);
  if ev is null then raise exception 'event_unavailable'; end if;
  return jsonb_build_object(
    'event', (select to_jsonb(e) from events e where id=ev),
    'beers', coalesce((select jsonb_agg(to_jsonb(b) order by b.position) from beers b where b.event_id=ev),'[]'),
    'questions', coalesce((select jsonb_agg(to_jsonb(q) order by q.position,q.id) from questions q where q.event_id=ev),'[]'),
    'participants', coalesce((select jsonb_agg(to_jsonb(p) - 'secret_token' order by p.created_at) from participants p where p.event_id=ev),'[]'),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r)) from ratings r join beers b on b.id=r.beer_id where b.event_id=ev),'[]'),
    'answers', coalesce((select jsonb_agg(to_jsonb(a)) from answers a join questions q on q.id=a.question_id where q.event_id=ev),'[]'),
    'display', coalesce((select to_jsonb(d) from display_state d where d.event_id=ev), '{"mode":"welcome","payload":{}}')
  );
end;
$$;

create function public.admin_upsert_event(p_session text,p_event jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare entry jsonb; new_categories jsonb := p_event->'categories'; new_tags jsonb := p_event->'tags';
begin
  perform admin_check(p_session);
  if char_length(btrim(coalesce(p_event->>'name',''))) not between 1 and 100
    or char_length(coalesce(p_event->>'join_code','')) > 80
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
    categories=new_categories,tags=new_tags where id=b_active();
end;
$$;

create function public.admin_upsert_beer(p_session text,p_beer jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active(); target uuid := nullif(p_beer->>'id','')::uuid; pos int := (p_beer->>'position')::int;
  strength numeric := (p_beer->>'abv')::numeric; price int := (p_beer->>'price_isk')::int;
begin
  perform admin_check(p_session);
  perform 1 from events where id=ev for update;
  if pos is null or pos not between 1 and 200 or char_length(btrim(coalesce(p_beer->>'name',''))) not between 1 and 100
    or (strength is not null and not strength between 0 and 100) or (price is not null and price < 0)
    or char_length(coalesce(p_beer->>'description','')) > 500
    or char_length(coalesce(p_beer->>'image_url','')) > 1000
    or (coalesce(p_beer->>'image_url','') <> '' and p_beer->>'image_url' !~* '^https://')
  then raise exception 'invalid_beer'; end if;
  if exists(select 1 from beers where event_id=ev and position=pos and id is distinct from target)
  then raise exception 'duplicate_position'; end if;
  if target is null then
    insert into beers(event_id, position, name) values(ev,pos,btrim(p_beer->>'name')) returning id into target;
  end if;
  update beers set position=pos,name=btrim(p_beer->>'name'),brewery=nullif(btrim(p_beer->>'brewery'),''),
    style=nullif(btrim(p_beer->>'style'),''),abv=strength,price_isk=price,
    description=nullif(btrim(p_beer->>'description'),''),image_url=nullif(btrim(p_beer->>'image_url'),'')
    where id=target and event_id=ev;
  if not found then raise exception 'beer_unavailable'; end if;
  return target;
end;
$$;

create function public.admin_delete_beer(p_session text,p_beer_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  perform admin_check(p_session);
  delete from beers where id=p_beer_id and event_id=b_active();
end;
$$;

create function public.admin_reorder_beers(p_session text,p_beer_ids uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active();
begin
  perform admin_check(p_session);
  perform 1 from events where id=ev for update;
  if cardinality(p_beer_ids) is distinct from (select count(*) from beers where event_id=ev)::int
    or cardinality(p_beer_ids) is distinct from (select count(distinct b.id) from beers b where b.event_id=ev and b.id=any(p_beer_ids))::int
  then raise exception 'invalid_beer_order'; end if;
  update beers set position=-position where event_id=ev;
  update beers set position=ordering.position::int from unnest(p_beer_ids) with ordinality ordering(id,position)
    where beers.event_id=ev and beers.id=ordering.id;
end;
$$;

create function public.admin_upsert_question(p_session text,p_question jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active(); target uuid := nullif(p_question->>'id','')::uuid;
  beer uuid := nullif(p_question->>'beer_id','')::uuid; kind text := p_question->>'type';
  prompt_text text := btrim(coalesce(p_question->>'prompt','')); choices jsonb := p_question->'options';
  option_number int := (p_question->>'correct_option')::int; number_answer numeric := (p_question->>'correct_number')::numeric;
  bool_answer boolean := (p_question->>'correct_bool')::boolean; auto text := nullif(p_question->>'auto_answer','');
  full_tolerance numeric := (p_question->>'tolerance_full')::numeric; half_tolerance numeric := (p_question->>'tolerance_half')::numeric;
begin
  perform admin_check(p_session);
  if char_length(prompt_text) not between 1 and 240 or kind is null or kind not in ('multiple_choice','numeric','boolean')
    or (beer is not null and not exists(select 1 from beers where id=beer and event_id=ev))
    or (auto is not null and (beer is null or not ((auto='group_avg_bucket' and kind='multiple_choice')
      or (auto='beats_previous' and kind='boolean'))))
  then raise exception 'invalid_question'; end if;
  if kind='multiple_choice' then
    if jsonb_typeof(choices) is distinct from 'array' then raise exception 'invalid_question'; end if;
    if jsonb_array_length(choices) not between 2 and 4
      or (auto='group_avg_bucket' and choices <> '["1–2","2–3","3–4","4–5"]'::jsonb)
      or (option_number is not null and (option_number < 0 or option_number >= jsonb_array_length(choices)))
      or exists(select 1 from jsonb_array_elements(choices) c where jsonb_typeof(c)<>'string'
        or char_length(btrim(c#>>'{}')) not between 1 and 100)
      or (select count(distinct lower(btrim(c#>>'{}'))) from jsonb_array_elements(choices) c) <> jsonb_array_length(choices)
    then raise exception 'invalid_question'; end if;
  elsif kind='numeric' and (coalesce(full_tolerance,0)<0 or coalesce(half_tolerance,full_tolerance,0)<coalesce(full_tolerance,0)
    or coalesce(abs(number_answer),0)>1e12 or coalesce(half_tolerance,0)>1e12 or coalesce(full_tolerance,0)>1e12)
  then raise exception 'invalid_question'; end if;
  if target is null then
    insert into questions(event_id,beer_id,type,prompt,position,is_open)
      select ev,beer,kind,prompt_text,coalesce(max(q.position),0)+1,
        case when beer is null then (select general_questions_open from events where id=ev)
          else (select voting_open from beers where id=beer) end
        from questions q where event_id=ev
      returning id into target;
  else
    perform 1 from questions where id=target and event_id=ev for update;
    if not found then raise exception 'invalid_question'; end if;
    if exists(select 1 from answers where question_id=target) and exists(
      select 1 from questions q where q.id=target and (q.type<>kind or q.beer_id is distinct from beer
        or q.options is distinct from (case when kind='multiple_choice' then choices end))
    ) then raise exception 'question_has_answers'; end if;
  end if;
  update questions set beer_id=beer,type=kind,prompt=prompt_text,auto_answer=auto,
    options=case when kind='multiple_choice' then choices end,
    correct_option=case when kind='multiple_choice' then case when auto is null then option_number
      when questions.auto_answer=auto and questions.beer_id=beer then questions.correct_option end end,
    correct_number=case when kind='numeric' then number_answer end,
    correct_bool=case when kind='boolean' then case when auto is null then bool_answer
      when questions.auto_answer=auto and questions.beer_id=beer then questions.correct_bool end end,
    tolerance_full=case when kind='numeric' then coalesce(full_tolerance,0) end,
    tolerance_half=case when kind='numeric' then coalesce(half_tolerance,full_tolerance,0) end
    where id=target;
  return target;
end;
$$;

create function public.admin_delete_question(p_session text,p_question_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$ begin perform admin_check(p_session); delete from questions where id=p_question_id and event_id=b_active(); end; $$;

create function public.admin_rename_participant(p_session text,p_participant_id uuid,p_name text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  perform admin_check(p_session);
  if char_length(btrim(coalesce(p_name,''))) not between 2 and 24 or p_name ~ '[[:cntrl:]]' then raise exception 'invalid_name'; end if;
  update participants set name=btrim(p_name) where id=p_participant_id and event_id=b_active();
exception when unique_violation then raise exception 'duplicate_name';
end;
$$;

create function public.admin_delete_participant(p_session text,p_participant_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$ begin perform admin_check(p_session); delete from participants where id=p_participant_id and event_id=b_active(); end; $$;

create function public.admin_set_active_beer(p_session text,p_beer_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active();
begin
  perform admin_check(p_session);
  if not exists(select 1 from beers where id=p_beer_id and event_id=ev) then raise exception 'beer_unavailable'; end if;
  update events set active_beer_id=p_beer_id,general_questions_open=false where id=ev;
end;
$$;

create function public.admin_set_beer_open(p_session text,p_beer_id uuid,p_open boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active();
begin
  perform admin_check(p_session);
  perform 1 from events where id=ev for update;
  update beers set voting_open=p_open where id=p_beer_id and event_id=ev;
  if not found then raise exception 'beer_unavailable'; end if;
  update questions set is_open=p_open,
    correct_option=case when p_open and auto_answer is not null then null else correct_option end,
    correct_bool=case when p_open and auto_answer is not null then null else correct_bool end
    where beer_id=p_beer_id and event_id=ev;
end;
$$;

create function public.admin_set_general_open(p_session text,p_open boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active();
begin
  perform admin_check(p_session);
  update events set general_questions_open=p_open where id=ev;
  update questions set is_open=p_open where event_id=ev and beer_id is null;
end;
$$;

create function public.admin_set_question_answer(p_session text,p_question_id uuid,p_option int,p_bool boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  perform admin_check(p_session);
  update questions set correct_option=p_option,correct_bool=p_bool where id=p_question_id and event_id=b_active()
    and not is_open and ((auto_answer='group_avg_bucket' and p_bool is null and (p_option is null or p_option between 0 and 3))
      or (auto_answer='beats_previous' and p_option is null));
  if not found then raise exception 'invalid_question'; end if;
end;
$$;

create function public.admin_set_phase(p_session text,p_phase text,p_summaries jsonb default '[]') returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active();
begin
  perform admin_check(p_session);
  if p_phase is null or p_phase not in ('lobby','tasting','results') then raise exception 'invalid_settings'; end if;
  update events set phase=p_phase,general_questions_open=false where id=ev;
  if p_phase='results' then
    delete from quiz_summaries s using participants p where p.id=s.participant_id and p.event_id=ev;
    insert into quiz_summaries(participant_id,points,rank)
      select p.id,x.points,x.rank from jsonb_to_recordset(p_summaries) x(id uuid,points int,rank int)
      join participants p on p.id=x.id and p.event_id=ev;
  end if;
end;
$$;

create function public.admin_set_comment_flags(p_session text,p_rating_id uuid,p_show boolean,p_hide_name boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  perform admin_check(p_session);
  update ratings r set show_on_tv=p_show,hide_name_on_tv=p_hide_name from beers b
    where b.id=r.beer_id and r.id=p_rating_id and b.event_id=b_active();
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
      'active_beer_id', ev.active_beer_id, 'categories',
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
          or (not ev.general_questions_open and q.beer_id = ev.active_beer_id
            and exists(select 1 from beers b where b.id=q.beer_id and b.voting_open)))), '[]'::jsonb),
    'answers', coalesce((select jsonb_agg(
      jsonb_build_object('question_id', a.question_id, 'option_index', a.option_index,
        'number_value', a.number_value, 'bool_value', a.bool_value)) from answers a
      where a.participant_id = guest.id), '[]'::jsonb)
  );
end;
$$;

create function public.save_answer(p_token text,p_question_id uuid,p_option int,p_number numeric,p_bool boolean) returns void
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
    or (q.beer_id is not null and (ev.general_questions_open or ev.active_beer_id is distinct from q.beer_id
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

create function public.get_my_summary(p_token text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare guest participants; phase_name text;
begin
  select p.* into guest from participants p join events e on e.id=p.event_id
    where e.is_active and p.secret_token=encode(digest(p_token,'sha256'),'hex');
  if not found then raise exception 'invalid_token'; end if;
  select phase into phase_name from events where id=guest.event_id;
  if phase_name<>'results' then raise exception 'results_unavailable'; end if;
  return jsonb_build_object('points',coalesce((select points from quiz_summaries where participant_id=guest.id),0),
    'rank',(select rank from quiz_summaries where participant_id=guest.id),
    'ratings',coalesce((select jsonb_agg(jsonb_build_object('beer_id',r.beer_id,'scores',r.scores,'tags',r.tags,'comment',r.comment))
      from ratings r where r.participant_id=guest.id),'[]'));
end;
$$;

create function public.admin_set_display(p_session text,p_mode text,p_payload jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid := b_active(); normalized jsonb := coalesce(p_payload,'{}');
begin
  perform admin_check(p_session);
  if p_mode is null or p_mode not in ('welcome','voting_status','beer_result','leaderboard_beers','award',
    'leaderboard_people','question_result','message','blank')
    or jsonb_typeof(normalized)<>'object' or octet_length(normalized::text)>100000
    or normalized::text ~ '"(secret_token|token|token_hash|password_hash|session)"[[:space:]]*:'
  then raise exception 'invalid_display'; end if;
  if p_mode='question_result' and not exists(select 1 from questions q join events e on e.id=q.event_id
    where e.id=ev and q.id::text=normalized->>'question_id' and (not q.is_open or e.phase='results'))
  then raise exception 'question_open'; end if;
  if p_mode='message' then normalized := jsonb_build_object('text',left(coalesce(normalized->>'text',''),240)); end if;
  insert into display_state(event_id,mode,payload,updated_at) values(ev,p_mode,normalized,clock_timestamp())
    on conflict(event_id) do update set mode=excluded.mode,payload=excluded.payload,updated_at=excluded.updated_at;
end;
$$;

create function public.tv_get_display() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev events; d display_state; display_mode text; data jsonb; beer uuid; people jsonb;
begin
  select * into ev from events where is_active;
  if not found then return '{"mode":"blank","version":"empty","data":{}}'; end if;
  select * into d from display_state where event_id=ev.id;
  display_mode := coalesce(d.mode,'welcome');
  if display_mode='welcome' then
    select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'avatar',p.avatar) order by p.created_at,p.id),'[]')
      into people from participants p where p.event_id=ev.id;
    data := jsonb_build_object('title',ev.name,'join_code',ev.join_code,'people',people);
  elsif display_mode='voting_status' then
    select id into beer from beers where event_id=ev.id and id=ev.active_beer_id;
    select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'avatar',p.avatar,'done',
      exists(select 1 from ratings r where r.participant_id=p.id and r.beer_id=beer
        and exists(select 1 from jsonb_array_elements(ev.categories) c where c->'enabled'='true')
        and not exists(select 1 from jsonb_array_elements(ev.categories) c where c->'enabled'='true' and not (r.scores ? (c->>'key')))))
      order by p.created_at,p.id),'[]') into people from participants p where p.event_id=ev.id;
    data := jsonb_build_object('beer',(select jsonb_build_object('name',b.name,'position',b.position,'brewery',b.brewery,
      'style',b.style,'abv',b.abv,'image_url',b.image_url) from beers b where id=beer),
      'people',people);
  elsif display_mode='question_result' and not exists(select 1 from questions q where q.event_id=ev.id
    and q.id::text=d.payload->>'question_id' and (not q.is_open or ev.phase='results')) then
    display_mode := 'blank'; data := '{}';
  elsif display_mode='blank' then data := '{}';
  else data := coalesce(d.payload,'{}');
  end if;
  return jsonb_build_object('mode',display_mode,'version',md5(display_mode||coalesce(d.updated_at::text,'')||data::text),'data',data);
end;
$$;

revoke execute on function public.b_active(),public.admin_get_all(text),public.admin_upsert_event(text,jsonb),
  public.admin_upsert_beer(text,jsonb),public.admin_delete_beer(text,uuid),public.admin_reorder_beers(text,uuid[]),
  public.admin_upsert_question(text,jsonb),public.admin_delete_question(text,uuid),
  public.admin_rename_participant(text,uuid,text),public.admin_delete_participant(text,uuid),
  public.admin_set_active_beer(text,uuid),public.admin_set_beer_open(text,uuid,boolean),public.admin_set_general_open(text,boolean),
  public.admin_set_question_answer(text,uuid,int,boolean),public.admin_set_phase(text,text,jsonb),
  public.admin_set_comment_flags(text,uuid,boolean,boolean),public.save_answer(text,uuid,int,numeric,boolean),
  public.get_my_summary(text),public.admin_set_display(text,text,jsonb),public.tv_get_display()
  from public, anon, authenticated;
grant execute on function public.admin_get_all(text),public.admin_upsert_event(text,jsonb),
  public.admin_upsert_beer(text,jsonb),public.admin_delete_beer(text,uuid),public.admin_reorder_beers(text,uuid[]),
  public.admin_upsert_question(text,jsonb),public.admin_delete_question(text,uuid),
  public.admin_rename_participant(text,uuid,text),public.admin_delete_participant(text,uuid),
  public.admin_set_active_beer(text,uuid),public.admin_set_beer_open(text,uuid,boolean),public.admin_set_general_open(text,boolean),
  public.admin_set_question_answer(text,uuid,int,boolean),public.admin_set_phase(text,text,jsonb),
  public.admin_set_comment_flags(text,uuid,boolean,boolean),public.save_answer(text,uuid,int,numeric,boolean),
  public.get_my_summary(text),public.admin_set_display(text,text,jsonb),public.tv_get_display() to anon;

commit;
