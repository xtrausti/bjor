begin;
set local role anon;

do $$
declare setup jsonb := current_setting('test.phase_c_setup')::jsonb;
  state jsonb; beer uuid; other_beer uuid; guest jsonb;
begin
  perform admin_import(null,setup);
  state := admin_get_all(null);
  beer := (state->'beers'->0->>'id')::uuid;
  other_beer := (state->'beers'->1->>'id')::uuid;
  if jsonb_array_length(state->'beers')<>2 or jsonb_array_length(state->'questions')<>4
    or state->'questions'->0->>'beer_id' is distinct from beer::text
    or state->'questions'->3->>'beer_id' is not null then raise exception 'Setup import lost beer/question links'; end if;

  begin
    perform admin_import(null,jsonb_set(setup,'{questions,0,beer_id}','"unknown-beer"'));
    raise exception 'Broken setup was accepted';
  exception when raise_exception then if sqlerrm<>'invalid_import' then raise; end if; end;
  if admin_get_all(null)->'beers' is distinct from state->'beers' then raise exception 'Failed import changed setup'; end if;

  perform admin_seed_test_data(null);
  state := admin_get_all(null);
  if jsonb_array_length(state->'participants')<>15 or jsonb_array_length(state->'ratings')<>30
    or jsonb_array_length(state->'answers')<>60 or state::text like '%secret_token%'
    then raise exception 'Unexpected test-data rows'; end if;
  begin
    perform admin_seed_test_data(null);
    raise exception 'Seeding accepted existing participants';
  exception when raise_exception then if sqlerrm<>'test_event_not_empty' then raise; end if; end;
  begin
    perform admin_import(null,setup);
    raise exception 'Import accepted existing participants';
  exception when raise_exception then if sqlerrm<>'import_has_participants' then raise; end if; end;

  begin
    perform admin_reset(null,'beer',beer,'hreinsa');
    raise exception 'Reset accepted an invalid confirmation';
  exception when raise_exception then if sqlerrm<>'reset_confirmation' then raise; end if; end;
  perform admin_reset(null,'beer',beer,'HREINSA');
  state := admin_get_all(null);
  if jsonb_array_length(state->'ratings')<>15 or jsonb_array_length(state->'answers')<>60
    or state->'ratings'->0->>'beer_id' is distinct from other_beer::text then raise exception 'Beer reset changed other data'; end if;

  guest := join_event('Raunverulegur gestur','stufur',null);
  perform admin_delete_test_data(null);
  state := admin_get_all(null);
  if jsonb_array_length(state->'participants')<>1 or state->'participants'->0->>'id' is distinct from guest->>'participant_id'
    or jsonb_array_length(state->'ratings')<>0 or jsonb_array_length(state->'answers')<>0
    then raise exception 'Deleting test data did not preserve the real participant'; end if;

  perform admin_set_phase(null,'tasting');
  perform admin_set_active_beer(null,beer);
  perform admin_set_beer_open(null,beer,true);
  perform save_rating(guest->>'token',beer,'{"look":4,"aroma":4,"taste":4,"finish":4,"christmas":4,"overall":4}',array[]::text[],null);
  perform save_answer(guest->>'token',(state->'questions'->0->>'id')::uuid,null,670,null);
  perform admin_reset(null,'ratings',null,'HREINSA');
  state := admin_get_all(null);
  if jsonb_array_length(state->'participants')<>1 or jsonb_array_length(state->'ratings')<>0
    or jsonb_array_length(state->'answers')<>0 then raise exception 'Ratings reset removed or retained the wrong rows'; end if;

  perform admin_reset(null,'participants',null,'HREINSA');
  state := admin_get_all(null);
  if jsonb_array_length(state->'participants')<>0 or state->'event'->>'phase'<>'tasting' then
    raise exception 'Participant reset changed the wrong data'; end if;
  perform admin_reset(null,'event',null,'HREINSA');
  state := admin_get_all(null);
  if state->'event'->>'phase'<>'lobby' or state->'event'->>'active_beer_id' is not null
    or state->'beers'->0->>'voting_open'<>'false' or jsonb_array_length(state->'beers')<>2
    or jsonb_array_length(state->'questions')<>4 or tv_get_display()->>'mode'<>'welcome'
    then raise exception 'Full reset did not preserve setup and return to welcome'; end if;
end;
$$;

rollback;
