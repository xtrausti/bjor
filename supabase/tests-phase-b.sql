begin;
select set_config('test.admin_password', gen_random_uuid()::text,true);
select admin_set_password(current_setting('test.admin_password'));
set local role anon;
do $$
declare session_id text; beer uuid; question uuid; general uuid; guest jsonb; token text;
  result jsonb; before_version text;
begin
  begin
    perform admin_get_all('invalid');
    raise exception 'Invalid session accepted';
  exception when raise_exception then if sqlerrm<>'invalid_admin_session' then raise; end if; end;
  session_id := admin_login(current_setting('test.admin_password'))->>'session';
  beer := admin_upsert_beer(session_id,'{"name":"Vetraröl","position":1}');
  perform admin_upsert_event(session_id,jsonb_build_object('name','Prufusmakk','join_code',null,
    'categories',admin_get_all(session_id)->'event'->'categories','tags',jsonb_build_array('Kanill')));
  question := admin_upsert_question(session_id,jsonb_build_object('beer_id',beer,'type','multiple_choice',
    'prompt','Hvaða bil?', 'options','["1–2","2–3","3–4","4–5"]'::jsonb,'auto_answer','group_avg_bucket'));
  general := admin_upsert_question(session_id,'{"type":"boolean","prompt":"Almenn spurning","correct_bool":false}');
  before_version := tv_get_display()->>'version';
  guest := join_event('Prufuþátttakandi','stufur',null);
  token := guest->>'token';
  result := tv_get_display();
  if result->>'version'=before_version or result->'data'->'people'->0->>'name'<>'Prufuþátttakandi'
    or result::text like '%secret_token%' then raise exception 'TV welcome state did not update safely'; end if;
  perform admin_set_phase(session_id,'tasting');
  perform admin_set_active_beer(session_id,beer);
  perform admin_set_beer_open(session_id,beer,true);
  perform admin_set_display(session_id,'voting_status','{}');
  result := get_state(token);
  if jsonb_array_length(result->'questions')<>1 or result::text like '%correct_option%' then raise exception 'Question state leaks answers'; end if;
  begin
    perform save_answer(token,question,4,null,null);
    raise exception 'Invalid option accepted';
  exception when raise_exception then if sqlerrm<>'invalid_answer' then raise; end if; end;
  perform save_answer(token,question,2,null,null);
  perform save_rating(token,beer,'{"look":4,"aroma":4,"taste":4,"finish":4,"christmas":4,"overall":4}',array['Kanill'],'Dæmi');
  if tv_get_display()->'data'->'people'->0->>'done'<>'true' then raise exception 'TV voting status missed a completed rating'; end if;
  begin
    perform admin_set_display(session_id,'question_result',jsonb_build_object('question_id',question));
    raise exception 'Open answer was published';
  exception when raise_exception then if sqlerrm<>'question_open' then raise; end if; end;
  perform admin_set_beer_open(session_id,beer,false);
  perform admin_set_question_answer(session_id,question,3,null);
  perform admin_set_display(session_id,'question_result',jsonb_build_object('question_id',question,'correct','4–5'));
  if tv_get_display()->'data'->>'correct'<>'4–5' then raise exception 'Selected result not shown'; end if;
  begin
    perform save_answer(token,question,1,null,null);
    raise exception 'Closed question accepted an answer';
  exception when raise_exception then if sqlerrm<>'question_closed' then raise; end if; end;
  perform admin_set_general_open(session_id,true);
  perform save_answer(token,general,null,null,false);
  perform admin_set_phase(session_id,'results',jsonb_build_array(jsonb_build_object('id',guest->>'participant_id','points',1,'rank',1)));
  result := get_my_summary(token);
  if result->>'points'<>'1' or result->>'rank'<>'1' or jsonb_array_length(result->'ratings')<>1 then raise exception 'Wrong private summary'; end if;
  if admin_get_all(session_id)::text like '%secret_token%' then raise exception 'Participant token hash leaked'; end if;
end;
$$;
rollback;
