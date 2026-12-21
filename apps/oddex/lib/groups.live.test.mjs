import { test } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

test('live anonymous access cannot read groups or execute invitation RPCs', { skip: !url || !key }, async () => {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  const groups = await fetch(new URL('/rest/v1/friend_groups?select=id', url), { headers });
  assert.equal(groups.status, 200);
  assert.deepEqual(await groups.json(), []);
  for (const functionName of ['accept_group_invitation', 'revoke_group_invitation']) {
    const response = await fetch(new URL(`/rest/v1/rpc/${functionName}`, url), {
      method: 'POST', headers, body: JSON.stringify({ invitation_id: '00000000-0000-0000-0000-000000000000' }),
    });
    assert.ok([401, 403].includes(response.status), `${functionName} must reject anonymous execution with an authorization error`);
  }
});
