-- Account-directed invitations. Wallet authentication is not configured yet.
create table public.group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.friend_groups(id) on delete cascade,
  invited_user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index group_invitations_recipient_idx on public.group_invitations(invited_user_id, created_at desc);
alter table public.group_invitations enable row level security;
create policy invitations_select on public.group_invitations for select to authenticated
  using (invited_user_id = (select auth.uid()) or invited_by = (select auth.uid()));
create policy invitations_create on public.group_invitations for insert to authenticated
  with check (
    invited_by = (select auth.uid()) and accepted_at is null
    and expires_at > now() and expires_at <= now() + interval '30 days'
    and exists (select 1 from public.friend_groups g where g.id = group_id and g.owner_id = (select auth.uid()))
  );
-- Atomic UPDATE claims the invitation exactly once, including concurrent calls.
create function public.accept_group_invitation(invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare selected_group uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  update public.group_invitations
    set accepted_at = now()
    where id = invitation_id and invited_user_id = (select auth.uid())
      and accepted_at is null and expires_at > now()
    returning group_id into selected_group;
  if selected_group is null then
    raise exception 'Invitation unavailable';
  end if;
  insert into public.group_members(group_id, user_id)
    values (selected_group, (select auth.uid()))
    on conflict (group_id, user_id) do nothing;
end;
$$;
revoke all on function public.accept_group_invitation(uuid) from public;
grant execute on function public.accept_group_invitation(uuid) to authenticated;
