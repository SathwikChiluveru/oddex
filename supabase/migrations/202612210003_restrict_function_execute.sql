-- Supabase default privileges may grant these roles EXECUTE explicitly. Revoking
-- PUBLIC alone does not remove those grants.
revoke execute on function public.accept_group_invitation(uuid) from public, anon;
revoke execute on function public.revoke_group_invitation(uuid) from public, anon;
revoke execute on function public.is_group_member(uuid) from public, anon;
revoke execute on function public.add_group_owner() from public, anon, authenticated;
grant execute on function public.accept_group_invitation(uuid) to authenticated;
grant execute on function public.revoke_group_invitation(uuid) to authenticated;
grant execute on function public.is_group_member(uuid) to authenticated;
