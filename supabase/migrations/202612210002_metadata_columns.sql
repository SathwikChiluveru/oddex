-- Only trusted backend code may link metadata to an on-chain market. A client
-- must not reserve arbitrary program addresses or choose server-generated IDs.
revoke insert on public.market_metadata from public, anon, authenticated;
grant insert (group_id, creator_id, question, rules) on public.market_metadata to authenticated;
