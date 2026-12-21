-- Run after all migrations as a privileged role.
do $$
declare f text;
begin
  foreach f in array array['public.accept_group_invitation(uuid)', 'public.revoke_group_invitation(uuid)', 'public.is_group_member(uuid)', 'public.add_group_owner()'] loop
    if has_function_privilege('anon', f, 'EXECUTE') then raise exception 'anon can execute %', f; end if;
  end loop;
  if has_function_privilege('authenticated', 'public.add_group_owner()', 'EXECUTE') then
    raise exception 'authenticated can execute trigger function';
  end if;
  foreach f in array array['public.accept_group_invitation(uuid)', 'public.revoke_group_invitation(uuid)', 'public.is_group_member(uuid)'] loop
    if not has_function_privilege('authenticated', f, 'EXECUTE') then raise exception 'authenticated cannot execute %', f; end if;
  end loop;
end $$;
