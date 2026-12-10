begin;

create or replace function public.get_lobby() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare result jsonb;
begin
  select jsonb_build_object('name', name, 'join_code_required', join_code is not null, 'phase', phase)
  into result from events where is_active;
  if result is null then raise exception 'event_unavailable'; end if;
  return result;
end;
$$;

create or replace function public.join_event(
  p_name text, p_avatar text, p_join_code text, p_device_token text default null,
  p_confirm_duplicate boolean default false
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  ev events;
  participant uuid;
  clean_name text := regexp_replace(btrim(coalesce(p_name, '')), '[[:space:]]+', ' ', 'g');
  candidate text := clean_name;
  suffix int := 1;
  suffix_text text;
  raw_token text := coalesce(p_device_token, encode(gen_random_bytes(32), 'hex'));
  hashed text := encode(digest(raw_token, 'sha256'), 'hex');
begin
  if raw_token !~ '^[0-9a-f]{64}$' then raise exception 'invalid_token'; end if;
  select * into ev from events where is_active for update;
  if not found then raise exception 'event_unavailable'; end if;
  select id into participant from participants where event_id = ev.id and secret_token = hashed;
  if found then return jsonb_build_object('participant_id', participant, 'token', raw_token); end if;
  if ev.phase <> 'lobby' then raise exception 'join_closed'; end if;
  if char_length(clean_name) not between 2 and 24 or clean_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name';
  end if;
  if p_avatar is null or p_avatar not in ('stekkjarstaur','giljagaur','stufur','thvorusleikir',
    'pottasleikir','askasleikir','hurdaskellir','skyrgamur','bjugnakraekir','gluggagaegir',
    'gattathefur','ketkrokur','kertasnikir') then raise exception 'invalid_avatar'; end if;
  if ev.join_code is not null and ev.join_code is distinct from btrim(p_join_code) then
    raise exception 'invalid_join_code';
  end if;
  if (select count(*) from participants where event_id = ev.id) >= 200
    or (select count(*) from participants where event_id = ev.id and created_at >= now() - interval '1 minute') >= 30
  then raise exception 'join_limit'; end if;
  while exists (select 1 from participants where event_id = ev.id and lower(name) = lower(candidate)) loop
    if p_confirm_duplicate is distinct from true then raise exception 'duplicate_name'; end if;
    suffix := suffix + 1;
    suffix_text := ' ' || suffix::text;
    candidate := left(clean_name, 24 - char_length(suffix_text)) || suffix_text;
  end loop;
  insert into participants(event_id, name, avatar, secret_token) values (ev.id, candidate, p_avatar, hashed)
    returning id into participant;
  return jsonb_build_object('participant_id', participant, 'token', raw_token);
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
        and ev.phase = 'tasting' and q.beer_id = ev.active_beer_id), '[]'::jsonb),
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
    (p_beer_id is distinct from ev.active_beer_id and not exists (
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
    set scores = excluded.scores, tags = excluded.tags, comment = excluded.comment, updated_at = now();
  update participants set last_seen_at = now() where id = guest;
end;
$$;

create or replace function public.admin_set_password(p_password text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  if p_password is null or char_length(p_password) < 8 or octet_length(p_password) > 72
    then raise exception 'invalid_password_length'; end if;
  perform pg_advisory_xact_lock(5620109);
  insert into admin_settings(id, password_hash) values (1, crypt(p_password, gen_salt('bf', 12)))
    on conflict (id) do update set password_hash = excluded.password_hash;
  delete from admin_sessions;
  delete from admin_login_attempts;
end;
$$;

create or replace function public.admin_check(p_session text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  if not exists (select 1 from admin_sessions
    where token_hash = encode(digest(p_session, 'sha256'), 'hex') and expires_at > clock_timestamp())
  then raise exception 'invalid_admin_session'; end if;
end;
$$;

create or replace function public.admin_login(p_password text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare hash text; raw_session text; expiry timestamptz; last_failure timestamptz;
begin
  perform pg_advisory_xact_lock(5620109);
  select max(at) into last_failure from admin_login_attempts
    where not ok and at > clock_timestamp() - interval '10 minutes' having count(*) >= 5;
  if last_failure is not null then return jsonb_build_object('error','admin_locked'); end if;
  delete from admin_login_attempts where at < clock_timestamp() - interval '10 minutes';
  select password_hash into hash from admin_settings where id = 1;
  if hash is null or p_password is null or octet_length(p_password) not between 8 and 72
    or crypt(p_password, hash) is distinct from hash
  then
    insert into admin_login_attempts(at, ok) values (clock_timestamp(), false);
    return jsonb_build_object('error','invalid_admin_password');
  end if;
  delete from admin_sessions where expires_at <= clock_timestamp();
  raw_session := encode(gen_random_bytes(32), 'hex');
  expiry := clock_timestamp() + interval '12 hours';
  insert into admin_sessions(token_hash, expires_at) values (encode(digest(raw_session, 'sha256'), 'hex'), expiry);
  return jsonb_build_object('session', raw_session, 'expires_at', expiry);
end;
$$;

create or replace function public.admin_logout(p_session text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  perform admin_check(p_session);
  delete from admin_sessions where token_hash = encode(digest(p_session, 'sha256'), 'hex');
end;
$$;

revoke execute on function public.get_lobby(), public.join_event(text,text,text,text,boolean),
  public.get_state(text), public.save_rating(text,uuid,jsonb,text[],text), public.admin_set_password(text),
  public.admin_check(text), public.admin_login(text), public.admin_logout(text) from public, anon, authenticated;
grant execute on function public.get_lobby(), public.join_event(text,text,text,text,boolean),
  public.get_state(text), public.save_rating(text,uuid,jsonb,text[],text),
  public.admin_login(text), public.admin_logout(text) to anon;

commit;
