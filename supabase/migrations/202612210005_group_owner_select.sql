-- INSERT RETURNING checks visibility before the AFTER INSERT membership trigger.
-- Owners may always read their own group, including during creation.
drop policy group_select on public.friend_groups;
create policy group_select on public.friend_groups for select to authenticated
  using (owner_id = (select auth.uid()) or public.is_group_member(id));
