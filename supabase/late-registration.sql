begin;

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
  if ev.phase not in ('lobby','tasting') then raise exception 'join_closed'; end if;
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

commit;
