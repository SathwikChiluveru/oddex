import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGroupClient } from './groups.mjs';

test('requires a real authenticated session configuration', () => {
  assert.throws(() => createGroupClient({ url: 'https://example.test', anonKey: 'key' }));
});
test('passes caller credentials and invitation payload', async () => {
  let seen;
  const client = createGroupClient({ url: 'https://example.test', anonKey: 'public-key', accessToken: 'user-token', fetchImpl: async (url, options) => {
    seen = { url: String(url), ...options };
    return { ok: true, status: 204 };
  }});
  await client.acceptInvitation('invitation-id');
  assert.equal(seen.url, 'https://example.test/rest/v1/rpc/accept_group_invitation');
  assert.equal(seen.headers.Authorization, 'Bearer user-token');
  assert.deepEqual(JSON.parse(seen.body), { invitation_id: 'invitation-id' });
});
test('does not hide backend permission failures', async () => {
  const client = createGroupClient({ url: 'https://example.test', anonKey: 'key', accessToken: 'token', fetchImpl: async () => ({ ok: false, status: 403 }) });
  await assert.rejects(client.listGroups(), /403/);
});
test('creates an account-directed invitation using the signed-in token', async () => {
  let seen;
  const client = createGroupClient({url: 'https://example.test', anonKey: 'key', accessToken: 'user', fetchImpl: async (url, options) => {
    seen = {url: String(url), ...options};
    return {ok: true, status: 201, json: async () => []};
  }});
  await client.invite('group-id', 'friend-id', 'owner-id', '2027-01-01T00:00:00Z');
  assert.equal(seen.url, 'https://example.test/rest/v1/group_invitations');
  assert.equal(seen.headers.Authorization, 'Bearer user');
  assert.deepEqual(JSON.parse(seen.body), {group_id:'group-id', invited_user_id:'friend-id', invited_by:'owner-id', expires_at:'2027-01-01T00:00:00Z'});
});
test('creates off-chain metadata with group and user identifiers', async () => {
  let seen;
  const client = createGroupClient({url: 'https://example.test', anonKey: 'key', accessToken: 'user', fetchImpl: async (url, options) => {
    seen = {url: String(url), ...options}; return {ok: true, status: 201, json: async () => []};
  }});
  await client.createMarketMetadata('group-id', 'user-id', 'Question?', 'Rules');
  assert.equal(seen.url, 'https://example.test/rest/v1/market_metadata');
  assert.deepEqual(JSON.parse(seen.body), {group_id:'group-id', creator_id:'user-id', question:'Question?', rules:'Rules'});
});
test('revokes an invitation through the authenticated RPC', async () => {
  let seen;
  const client = createGroupClient({url: 'https://example.test', anonKey: 'key', accessToken: 'token', fetchImpl: async (url, options) => {
    seen = {url: String(url), ...options}; return {ok: true, status: 204};
  }});
  await client.revokeInvitation('invitation-id');
  assert.equal(seen.url, 'https://example.test/rest/v1/rpc/revoke_group_invitation');
  assert.deepEqual(JSON.parse(seen.body), {invitation_id: 'invitation-id'});
  assert.equal(seen.headers.Authorization, 'Bearer token');
});
