-- Run only against a disposable PostgreSQL database with mocked auth.uid().
begin;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.friend_groups, public.group_members, public.group_invitations to authenticated;
grant select on public.market_metadata to authenticated;
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'), ('00000000-0000-0000-0000-000000000003');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into public.friend_groups(id,name,owner_id) values ('10000000-0000-0000-0000-000000000001','Friends','00000000-0000-0000-0000-000000000001');
insert into public.group_invitations(id,group_id,invited_user_id,invited_by,expires_at) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',now()+interval '1 day');
insert into public.market_metadata(group_id,creator_id,question,rules) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','Will it rain?','Observed rainfall');
do $$ begin begin insert into public.market_metadata(group_id,creator_id,question,rules,program_market_address) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','Question','Rules','fake'); raise exception 'Address insertion unexpectedly allowed'; exception when insufficient_privilege then null; end; begin insert into public.market_metadata(id,group_id,creator_id,question,rules) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','Question','Rules'); raise exception 'ID insertion unexpectedly allowed'; exception when insufficient_privilege then null; end; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$ begin if (select count(*) from public.friend_groups) <> 0 then raise exception 'Non-member can read group'; end if; if (select count(*) from public.group_invitations) <> 0 then raise exception 'Non-recipient can read invite'; end if; begin perform public.accept_group_invitation('20000000-0000-0000-0000-000000000001'); raise exception 'Non-recipient accepted invitation'; exception when raise_exception then if sqlerrm <> 'Invitation unavailable' then raise; end if; end; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select public.accept_group_invitation('20000000-0000-0000-0000-000000000001');
do $$ begin if (select count(*) from public.friend_groups) <> 1 then raise exception 'Recipient cannot read joined group'; end if; begin perform public.accept_group_invitation('20000000-0000-0000-0000-000000000001'); raise exception 'Invitation accepted twice'; exception when raise_exception then if sqlerrm <> 'Invitation unavailable' then raise; end if; end; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
insert into public.group_invitations(id,group_id,invited_user_id,invited_by,expires_at) values ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',now()+interval '1 day');
do $$ begin begin perform public.revoke_group_invitation('20000000-0000-0000-0000-000000000001'); raise exception 'Accepted invitation was revoked'; exception when raise_exception then if sqlerrm <> 'Invitation unavailable' then raise; end if; end; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin begin perform public.revoke_group_invitation('20000000-0000-0000-0000-000000000002'); raise exception 'Non-owner revoked invitation'; exception when raise_exception then if sqlerrm <> 'Invitation unavailable' then raise; end if; end; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.revoke_group_invitation('20000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin begin perform public.accept_group_invitation('20000000-0000-0000-0000-000000000002'); raise exception 'Revoked invitation accepted'; exception when raise_exception then if sqlerrm <> 'Invitation unavailable' then raise; end if; end; end $$;
rollback;


