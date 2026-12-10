begin;
set local role anon;

do $$
declare original_open boolean;
begin
  original_open := (admin_get_all(null)->'event'->>'general_questions_open')::boolean;
  if original_open is null then raise exception 'Open dashboard could not read the event'; end if;
  perform admin_set_general_open(null, not original_open);
  if (admin_get_all(null)->'event'->>'general_questions_open')::boolean is distinct from (not original_open) then
    raise exception 'Open dashboard could not update the event';
  end if;
  if has_table_privilege('anon', 'public.participants', 'select')
    or has_function_privilege('anon', 'public.admin_set_password(text)', 'execute') then
    raise exception 'Open dashboard granted direct access to protected data or credentials';
  end if;
end;
$$;

rollback;
