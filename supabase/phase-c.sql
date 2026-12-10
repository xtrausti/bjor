begin;

create function public.admin_reset(p_session text, p_scope text, p_beer_id uuid, p_confirm text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid;
begin
  perform admin_check(p_session);
  if p_confirm is distinct from 'HREINSA' then raise exception 'reset_confirmation'; end if;
  if p_scope is null or p_scope not in ('beer','ratings','participants','event') then raise exception 'invalid_reset'; end if;
  select id into ev from events where is_active for update;
  if ev is null then raise exception 'event_unavailable'; end if;

  if p_scope = 'beer' then
    if not exists (select 1 from beers where event_id=ev and id=p_beer_id) then raise exception 'beer_unavailable'; end if;
    update beers set voting_open=false where id=p_beer_id;
    update questions set is_open=false where event_id=ev and beer_id=p_beer_id;
    delete from ratings where beer_id=p_beer_id;
  elsif p_scope = 'ratings' then
    update events set general_questions_open=false where id=ev;
    update beers set voting_open=false where event_id=ev;
    update questions set is_open=false where event_id=ev;
    delete from ratings using beers where ratings.beer_id=beers.id and beers.event_id=ev;
    delete from answers using questions where answers.question_id=questions.id and questions.event_id=ev;
  else
    delete from participants where event_id=ev;
  end if;

  update questions set correct_option=null,correct_bool=null
    where event_id=ev and auto_answer is not null and (p_scope<>'beer' or beer_id=p_beer_id);
  delete from quiz_summaries using participants where quiz_summaries.participant_id=participants.id and participants.event_id=ev;
  if p_scope = 'event' then
    update events set phase='lobby',active_beer_id=null,general_questions_open=false where id=ev;
    update beers set voting_open=false where event_id=ev;
    update questions set is_open=false where event_id=ev;
  end if;
  perform admin_set_display(p_session,'welcome','{}');
end;
$$;

create function public.admin_import(p_session text, p_json jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid; item jsonb; old_id text; new_id uuid; beer_ids jsonb := '{}';
begin
  perform admin_check(p_session);
  if (p_json->'version') is distinct from '1'::jsonb
    or jsonb_typeof(p_json->'event') is distinct from 'object'
    or jsonb_typeof(p_json->'beers') is distinct from 'array'
    or jsonb_typeof(p_json->'questions') is distinct from 'array' then raise exception 'invalid_import'; end if;
  if jsonb_array_length(p_json->'beers') > 200 or jsonb_array_length(p_json->'questions') > 1000
    then raise exception 'invalid_import'; end if;
  select id into ev from events where is_active for update;
  if ev is null then raise exception 'event_unavailable'; end if;
  if exists (select 1 from participants where event_id=ev) then raise exception 'import_has_participants'; end if;

  perform admin_upsert_event(p_session,p_json->'event');
  update events set phase='lobby',active_beer_id=null,general_questions_open=false where id=ev;
  delete from questions where event_id=ev;
  delete from beers where event_id=ev;
  for item in select value from jsonb_array_elements(p_json->'beers') loop
    old_id := item->>'id';
    if char_length(coalesce(old_id,'')) not between 1 and 100 or beer_ids ? old_id
      then raise exception 'invalid_import'; end if;
    new_id := admin_upsert_beer(p_session,item - 'id');
    beer_ids := beer_ids || jsonb_build_object(old_id,new_id);
  end loop;
  for item in select value from jsonb_array_elements(p_json->'questions') with ordinality as q(value,number)
    order by q.number loop
    old_id := item->>'beer_id';
    if old_id is not null and not (beer_ids ? old_id) then raise exception 'invalid_import'; end if;
    perform admin_upsert_question(p_session,(item - 'id') || jsonb_build_object('beer_id',beer_ids->old_id));
  end loop;
  perform admin_set_display(p_session,'welcome','{}');
exception when data_exception then raise exception 'invalid_import';
end;
$$;

create function public.admin_seed_test_data(p_session text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev events;
  avatars text[] := array['stekkjarstaur','giljagaur','stufur','thvorusleikir','pottasleikir','askasleikir',
    'hurdaskellir','skyrgamur','bjugnakraekir','gluggagaegir','gattathefur','ketkrokur','kertasnikir'];
begin
  perform admin_check(p_session);
  select * into ev from events where is_active for update;
  if not found then raise exception 'event_unavailable'; end if;
  if exists (select 1 from participants where event_id=ev.id) then raise exception 'test_event_not_empty'; end if;

  insert into participants(event_id,name,avatar,secret_token,is_test)
    select ev.id,'Prufuþátttakandi '||n,avatars[1+(n-1)%cardinality(avatars)],encode(gen_random_bytes(32),'hex'),true
    from generate_series(1,15) as n;
  insert into ratings(beer_id,participant_id,scores)
    select b.id,p.id,jsonb_object_agg(c->>'key',1+floor(random()*5)::int)
    from beers b cross join participants p cross join jsonb_array_elements(ev.categories) c
    where b.event_id=ev.id and p.event_id=ev.id and c->'enabled'='true'
    group by b.id,p.id;
  insert into answers(question_id,participant_id,option_index,number_value,bool_value)
    select q.id,p.id,
      case when q.type='multiple_choice' then floor(random()*jsonb_array_length(q.options))::int end,
      case when q.type='numeric' then round(coalesce(q.correct_number,10)+(2*random()-1)::numeric*greatest(1,coalesce(q.tolerance_half,0)),2) end,
      case when q.type='boolean' then random()<0.5 end
    from questions q cross join participants p where q.event_id=ev.id and p.event_id=ev.id;
end;
$$;

create function public.admin_delete_test_data(p_session text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare ev uuid;
begin
  perform admin_check(p_session);
  select id into ev from events where is_active for update;
  if ev is null then raise exception 'event_unavailable'; end if;
  delete from participants where event_id=ev and is_test;
  if not found then return; end if;
  delete from quiz_summaries using participants where quiz_summaries.participant_id=participants.id and participants.event_id=ev;
  update questions set correct_option=null,correct_bool=null where event_id=ev and auto_answer is not null;
  perform admin_set_display(p_session,'welcome','{}');
end;
$$;

revoke execute on function public.admin_reset(text,text,uuid,text),public.admin_import(text,jsonb),
  public.admin_seed_test_data(text),public.admin_delete_test_data(text) from public,anon,authenticated;
grant execute on function public.admin_reset(text,text,uuid,text),public.admin_import(text,jsonb),
  public.admin_seed_test_data(text),public.admin_delete_test_data(text) to anon;

commit;
