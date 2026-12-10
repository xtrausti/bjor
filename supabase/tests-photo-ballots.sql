begin;
set local role anon;

do $$
declare first_beer uuid; second_beer uuid; first_question uuid; second_question uuid; guest text; state jsonb; event_settings jsonb;
begin
  first_beer := admin_upsert_beer(null,'{"name":"Fyrri bjór","position":1}');
  second_beer := admin_upsert_beer(null,'{"name":"Seinni bjór","position":2}');
  first_question := admin_upsert_question(null,jsonb_build_object('beer_id',first_beer,'type','multiple_choice',
    'prompt','Hvað kostar fyrri bjórinn?', 'options','["300 kr.","400 kr.","500 kr.","600 kr."]'::jsonb,'correct_option',1));
  second_question := admin_upsert_question(null,jsonb_build_object('beer_id',second_beer,'type','multiple_choice',
    'prompt','Hvað kostar seinni bjórinn?', 'options','["400 kr.","500 kr.","600 kr.","700 kr."]'::jsonb,'correct_option',2));
  guest := join_event('Prufusmakkari','stufur',null)->>'token';
  perform admin_set_phase(null,'tasting');
  perform admin_set_active_beer(null,first_beer);
  perform admin_set_beer_open(null,first_beer,true);
  perform admin_set_beer_open(null,second_beer,true);
  state := get_state(guest);
  if jsonb_array_length(state->'questions')<>1 or state->'questions'->0->>'id' is distinct from first_question::text then
    raise exception 'Guided tasting should expose only the active beer question'; end if;

  event_settings := admin_get_all(null)->'event';
  perform admin_upsert_event(null,event_settings || '{"simple_ballot":true}'::jsonb);
  state := get_state(guest);
  if jsonb_array_length(state->'questions')<>2 or state->'event'->'simple_ballot' is distinct from 'true'::jsonb
    or state::text like '%correct_option%' or state::text like '%price_isk%' then raise exception 'Unexpected ballot state'; end if;
  perform save_rating(guest,second_beer,'{"look":4,"overall":5}',array[]::text[],null);
  perform save_answer(guest,second_question,2,null,null);
  state := get_state(guest);
  if state->'ratings'->0->'scores'->>'overall' is distinct from '5'
    or state->'answers'->0->>'option_index' is distinct from '2' then raise exception 'Open non-active ballot did not save'; end if;

  perform admin_set_beer_open(null,second_beer,false);
  begin
    perform save_answer(guest,second_question,1,null,null);
    raise exception 'Closed ballot accepted an answer';
  exception when raise_exception then if sqlerrm<>'question_closed' then raise; end if; end;
  begin
    perform save_rating(guest,second_beer,'{"overall":1}',array[]::text[],null);
    raise exception 'Closed ballot accepted a rating';
  exception when raise_exception then if sqlerrm<>'beer_closed' then raise; end if; end;
end;
$$;

rollback;
