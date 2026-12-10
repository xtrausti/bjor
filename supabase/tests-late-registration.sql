begin;
set local role anon;

do $$
declare guest jsonb; token text := repeat('a',64); state jsonb; beer_id uuid;
begin
  perform admin_upsert_event(null,(admin_get_all(null)->'event') || '{"join_code":"prufu-kodi","simple_ballot":true}'::jsonb);
  beer_id := admin_upsert_beer(null,'{"name":"Vetraröl","position":1}');
  perform admin_set_phase(null,'tasting');
  begin
    perform join_event('Seinn gestur','stufur','rangur-kodi',token);
    raise exception 'Late signup ignored the join code';
  exception when raise_exception then if sqlerrm <> 'invalid_join_code' then raise; end if; end;

  guest := join_event('Seinn gestur','stufur','prufu-kodi',token);
  state := get_state(guest->>'token');
  if state->'event'->>'phase' is distinct from 'tasting' or state->'beers'->0->'voting_open' is distinct from 'true'::jsonb then
    raise exception 'Late participant did not enter the open tasting'; end if;
  perform save_rating(token,beer_id,'{"overall":4}',array[]::text[],null);
  perform admin_set_phase(null,'results');
  begin
    perform join_event('Nýr gestur','stufur','prufu-kodi');
    raise exception 'Results accepted a new signup';
  exception when raise_exception then if sqlerrm <> 'join_closed' then raise; end if; end;
  if join_event('Seinn gestur','stufur','prufu-kodi',token)->>'participant_id' is distinct from guest->>'participant_id' then
    raise exception 'Returning participant lost access during results'; end if;
end;
$$;

rollback;
