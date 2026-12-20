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
