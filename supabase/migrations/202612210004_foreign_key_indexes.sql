-- Support membership checks, group lookups and cascading foreign-key actions.
create index friend_groups_owner_id_idx on public.friend_groups(owner_id);
create index group_members_user_id_idx on public.group_members(user_id);
create index group_invitations_group_id_idx on public.group_invitations(group_id);
create index group_invitations_invited_by_idx on public.group_invitations(invited_by);
create index market_metadata_group_id_idx on public.market_metadata(group_id);
create index market_metadata_creator_id_idx on public.market_metadata(creator_id);
