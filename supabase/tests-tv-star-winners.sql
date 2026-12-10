begin;
set local role anon;

do $$
declare beer uuid; first_guest text; second_guest text; third_guest text; raw_average numeric;
begin
  perform admin_upsert_event(null,(admin_get_all(null)->'event') || '{"simple_ballot":true}'::jsonb);
  beer := admin_upsert_beer(null,'{"name":"Stjörnubjór","position":1}');
  first_guest := join_event('Prufa eitt','stufur',null)->>'token';
  second_guest := join_event('Prufa tvö','stufur',null)->>'token';
  third_guest := join_event('Prufa þrjú','stufur',null)->>'token';
  perform admin_set_phase(null,'tasting');
  perform save_rating(first_guest,beer,'{"look":3}',array[]::text[],null);
  perform save_rating(second_guest,beer,'{"look":3}',array[]::text[],null);
  perform save_rating(third_guest,beer,'{"look":4}',array[]::text[],null);
  perform admin_set_phase(null,'results');
  raw_average := (tv_get_display()->'data'->'beers'->0->'stars'->0->>'average')::numeric;
  if raw_average is distinct from 10.0/3 then raise exception 'The TV received a prematurely rounded average: %', raw_average; end if;
end;
$$;

rollback;
