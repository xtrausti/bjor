begin;

-- Run in a dedicated development project. All fixtures are rolled back.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.ratings'::regclass)
    or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ratings')
    or has_table_privilege('anon', 'public.ratings', 'select')
    or has_function_privilege('anon', 'public.admin_set_password(text)', 'execute')
    or has_function_privilege('authenticated', 'public.get_state(text)', 'execute')
  then raise exception 'Database privileges do not match the RPC-only design'; end if;
  if exists (select 1 from events e where e.is_active and exists
    (select 1 from participants p where p.event_id = e.id))
  then raise exception 'Keyrðu prófið í tómu prufuverkefni.'; end if;
end;
$$;

update events set is_active = false where is_active;
insert into events(id, name, join_code) values ('00000000-0000-4000-8000-000000000001', 'Prufuviðburður', 'prufukodi');
insert into beers(id,event_id,position,name,voting_open)
values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 1, 'Prufubjór', true);
insert into questions(event_id, beer_id, type, prompt, options, correct_option)
values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
  'multiple_choice','Prufuspurning','["A","B"]',1);

select set_config('test.admin_password', gen_random_uuid()::text, true);
select admin_set_password(current_setting('test.admin_password'));
set local role anon;
do $$
declare first jsonb; again jsonb; second jsonb; token text := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''); session_token text;
begin
  if (get_lobby()->>'join_code_required') <> 'true' then raise exception 'Code requirement missing'; end if;
  begin
    perform * from ratings;
    raise exception 'Anonymous users can read ratings';
  exception when insufficient_privilege then null; end;
  begin
    perform join_event('Anna','stufur','incorrect',token);
    raise exception 'Incorrect join code accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_join_code' then raise; end if; end;
  first := join_event('Anna','stufur','prufukodi',token);
  again := join_event('Anna','stufur','prufukodi',token);
  if first is distinct from again then raise exception 'Join is not idempotent'; end if;
  begin
    perform join_event('Anna','stufur','prufukodi');
    raise exception 'Name conflict was not reported';
  exception when raise_exception then if sqlerrm <> 'duplicate_name' then raise; end if; end;
  second := join_event('Anna','stufur','prufukodi',null,true);
  if (get_state(second->>'token')->'participant'->>'name') <> 'Anna 2' then raise exception 'Name was not suffixed'; end if;
  perform set_config('test.guest',token,true);
  perform set_config('test.other',second->>'token',true);
  begin
    perform admin_logout(token);
    raise exception 'Invalid admin session accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_admin_session' then raise; end if; end;
  session_token := admin_login(current_setting('test.admin_password'))->>'session';
  if session_token is null then raise exception 'Admin login did not create a session'; end if;
  perform admin_logout(session_token);
  begin
    perform admin_logout(session_token);
    raise exception 'Logged out session remained valid';
  exception when raise_exception then if sqlerrm <> 'invalid_admin_session' then raise; end if; end;
  for i in 1..5 loop
    if admin_login(gen_random_uuid()::text)->>'error' <> 'invalid_admin_password' then raise exception 'Unexpected login result'; end if;
  end loop;
  if admin_login(current_setting('test.admin_password'))->>'error' <> 'admin_locked' then raise exception 'Lockout failed'; end if;
end;
$$;
reset role;

update events set phase = 'tasting', active_beer_id = '00000000-0000-4000-8000-000000000002'
where is_active;
set local role anon;
do $$
declare token text := current_setting('test.guest'); state jsonb;
  beer uuid := '00000000-0000-4000-8000-000000000002';
begin
  state := get_state(token);
  if jsonb_array_length(state->'questions') <> 1 or state::text ~ '"(correct_option|secret_token|join_code)"'
  then raise exception 'Unexpected participant state'; end if;
  begin
    perform save_rating(token,beer,'{"overall":0}','{}',null);
    raise exception 'Invalid star count accepted';
  exception when raise_exception then if sqlerrm <> 'invalid_rating' then raise; end if; end;
  perform save_rating(token,beer,'{"overall":4}',array['Kanill'],'Dæmi');
  perform save_rating(token,beer,'{"overall":5}',array['Kanill'],'Breytt');
  state := get_state(token);
  if jsonb_array_length(state->'ratings') <> 1 or state->'ratings'->0->'scores'->>'overall' <> '5'
    then raise exception 'Rating upsert failed'; end if;
  if jsonb_array_length(get_state(current_setting('test.other'))->'ratings') <> 0
    then raise exception 'Another participant can view ratings'; end if;
end;
$$;
reset role;
update beers set voting_open = false where id = '00000000-0000-4000-8000-000000000002';
set local role anon;
do $$
begin
  begin
    perform save_rating(current_setting('test.guest'),'00000000-0000-4000-8000-000000000002','{"overall":1}','{}',null);
    raise exception 'Closed beer accepted a rating';
  exception when raise_exception then if sqlerrm <> 'beer_closed' then raise; end if; end;
end;
$$;
rollback;
