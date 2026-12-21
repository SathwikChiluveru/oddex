-- Group owners can revoke pending invitations. Existing membership is unchanged.
create function public.revoke_group_invitation(invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  delete from public.group_invitations i
  where i.id = invitation_id and i.accepted_at is null
    and exists (select 1 from public.friend_groups g where g.id = i.group_id and g.owner_id = (select auth.uid()));
  if not found then raise exception 'Invitation unavailable'; end if;
end;
$$;
revoke all on function public.revoke_group_invitation(uuid) from public;
grant execute on function public.revoke_group_invitation(uuid) to authenticated;
