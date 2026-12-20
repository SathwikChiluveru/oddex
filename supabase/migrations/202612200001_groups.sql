-- Off-chain metadata only. Financial balances and settlement belong on chain.
create extension if not exists pgcrypto;
create table public.friend_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table public.group_members (
  group_id uuid not null references public.friend_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table public.market_metadata (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.friend_groups(id) on delete cascade,
  creator_id uuid not null references auth.users(id),
  question text not null check (char_length(trim(question)) between 1 and 240),
  rules text not null check (char_length(trim(rules)) between 1 and 5000),
  program_market_address text unique,
  created_at timestamptz not null default now()
);
-- SECURITY DEFINER avoids recursive RLS while exposing only membership checks.
create function public.is_group_member(group_key uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members where group_id = group_key and user_id = (select auth.uid()));
$$;
revoke all on function public.is_group_member(uuid) from public;
grant execute on function public.is_group_member(uuid) to authenticated;
create function public.add_group_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.group_members(group_id, user_id) values (new.id, new.owner_id);
  return new;
end;
$$;
revoke all on function public.add_group_owner() from public;
create trigger friend_group_owner after insert on public.friend_groups
for each row execute function public.add_group_owner();
alter table public.friend_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.market_metadata enable row level security;
create policy group_select on public.friend_groups for select to authenticated using (public.is_group_member(id));
create policy group_insert on public.friend_groups for insert to authenticated with check (owner_id = (select auth.uid()));
create policy members_select on public.group_members for select to authenticated using (public.is_group_member(group_id));
create policy metadata_select on public.market_metadata for select to authenticated using (public.is_group_member(group_id));
create policy metadata_insert on public.market_metadata for insert to authenticated with check (creator_id = (select auth.uid()) and public.is_group_member(group_id));
-- Invites, edits, and deletions intentionally require additional authorization design.
