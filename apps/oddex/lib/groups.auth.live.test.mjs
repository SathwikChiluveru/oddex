import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign } from 'node:crypto';
import { Keypair } from '@solana/web3.js';
import { createClient } from '@supabase/supabase-js';
import { createGroupClient } from './groups.mjs';

// Explicit opt-in. This creates two Supabase users and a group which cannot
// currently be deleted via the public API. An administrator must remove them.
test('live wallet authentication and group invitations', {skip: process.env.ODDEX_LIVE_WRITE_TEST !== '1'}, async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  assert.ok(url && key, 'Supabase URL and publishable key required');
  async function login() {
    const pair = Keypair.generate();
    const privateKey = createPrivateKey({key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(pair.secretKey.slice(0,32))]), format:'der', type:'pkcs8'});
    const wallet = {publicKey: pair.publicKey, signMessage: async message => new Uint8Array(sign(null, message, privateKey))};
    const client = createClient(url, key, {auth:{persistSession:false, autoRefreshToken:false}});
    const {data, error} = await client.auth.signInWithWeb3({chain:'solana', wallet, statement:'Sign in to Oddex.', options:{url:'http://localhost:3001'}});
    if (error) throw error;
    return {client, session:data.session, api:createGroupClient({url, anonKey:key, accessToken:data.session.access_token, fetchImpl: async (...args) => { const response = await fetch(...args); if (!response.ok) console.log("REST error", response.status, await response.clone().text()); return response; }})};
  }
  const owner = await login(), friend = await login();
  try {
    const groupName = `Integration test ${Date.now()}`;
    const [group] = await owner.api.createGroup(groupName, owner.session.user.id);
    assert.ok((await owner.api.listGroups()).some(item => item.id === group.id));
    assert.ok(!(await friend.api.listGroups()).some(item => item.id === group.id));
    const [invitation] = await owner.api.invite(group.id, friend.session.user.id, owner.session.user.id, new Date(Date.now()+3600000).toISOString());
    await friend.api.acceptInvitation(invitation.id);
    assert.ok((await friend.api.listGroups()).some(item => item.id === group.id));
    await assert.rejects(friend.api.acceptInvitation(invitation.id));
    console.log(`Created test group ${group.id}; admin cleanup is required.`);
  } finally {
    await owner.client.auth.signOut(); await friend.client.auth.signOut();
  }
});
