begin;
set local role anon;

do $$
declare first_beer uuid; second_beer uuid; third_beer uuid; price_q uuid; numeric_q uuid;
  guest_a text; guest_b text; state jsonb; results jsonb;
begin
  perform admin_upsert_event(null,(admin_get_all(null)->'event') || '{"simple_ballot":true}'::jsonb);
  first_beer := admin_upsert_beer(null,'{"name":"Verðval","position":1,"price_isk":599}');
  second_beer := admin_upsert_beer(null,'{"name":"Tölugisk","position":2}');
  price_q := admin_upsert_question(null,jsonb_build_object('beer_id',first_beer,'type','multiple_choice',
    'prompt','C – Hvað kostar hann?','options','["399 kr.","499 kr.","599 kr.","699 kr."]'::jsonb,'correct_option',2));
  numeric_q := admin_upsert_question(null,jsonb_build_object('beer_id',second_beer,'type','numeric',
    'prompt','Hvert er verðið?','correct_number',500));
  guest_a := join_event('Prufa eitt','stufur',null)->>'token';
  guest_b := join_event('Prufa tvö','stufur',null)->>'token';

  perform admin_set_phase(null,'tasting');
  third_beer := admin_upsert_beer(null,'{"name":"Án verðspurningar","position":3}');
  state := get_state(guest_a);
  if jsonb_array_length(state->'questions')<>2 or exists
    (select 1 from jsonb_array_elements(state->'beers') as b where b->'voting_open' <> 'true'::jsonb)
    then raise exception 'Simultaneous tasting did not open every beer'; end if;
  perform save_rating(guest_a,third_beer,'{"overall":5}',array[]::text[],null);
  perform save_answer(guest_a,price_q,0,null,null);
  perform save_answer(guest_b,price_q,2,null,null);
  perform save_answer(guest_a,numeric_q,null,700,null);
  perform save_answer(guest_b,numeric_q,null,500,null);
  begin
    perform admin_set_display(null,'tasting_results','{}');
    raise exception 'Tasting results could be published while voting is open';
  exception when raise_exception then if sqlerrm<>'results_unavailable' then raise; end if; end;

  perform admin_set_phase(null,'results');
  results := tv_get_display();
  if results->>'mode' is distinct from 'tasting_results' then raise exception 'Results were not shown automatically'; end if;
  results := results->'data'->'beers';
  if jsonb_array_length(results)<>3 or (results->0->>'guess_average')::numeric is distinct from 499
    or (results->0->>'correct_price')::numeric is distinct from 599 or (results->0->>'deviation')::numeric is distinct from -16.7
    or (results->1->>'guess_average')::numeric is distinct from 600 or (results->1->>'deviation')::numeric is distinct from 20
    or (results->2->>'has_price_question')::boolean is distinct from false or results->2->>'deviation' is not null
    then raise exception 'Incorrect price results: %', results; end if;
  if exists(select 1 from jsonb_array_elements(get_state(guest_a)->'beers') b where b->'voting_open'='true'::jsonb)
    then raise exception 'Results left voting open'; end if;
  perform admin_set_phase(null,'tasting');
  if tv_get_display()->>'mode' is distinct from 'welcome' then raise exception 'Old results remained public on reopen'; end if;
end;
$$;

rollback;
