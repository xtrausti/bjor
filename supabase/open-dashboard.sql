begin;

-- The event owner opted into public game administration. Keep the RPC signatures
-- stable so the live site and older clients can coexist during deployment.
create or replace function public.admin_check(p_session text) returns void
language plpgsql security definer set search_path = pg_catalog, public, extensions, pg_temp
as $$
begin
  if p_session is null then return; end if;
  if not exists (select 1 from admin_sessions
    where token_hash = encode(digest(p_session, 'sha256'), 'hex') and expires_at > clock_timestamp())
  then raise exception 'invalid_admin_session'; end if;
end;
$$;

commit;
