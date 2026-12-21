'use client';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { createGroupClient } from '../lib/groups.mjs';
export default function GroupAccount() {
  const client = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);
  const [session, setSession] = useState(null), [groups, setGroups] = useState([]), [name, setName] = useState(''), [message, setMessage] = useState('');
  const [invitations, setInvitations] = useState([]), [inviteGroup, setInviteGroup] = useState(''), [recipient, setRecipient] = useState('');
  const [marketGroup, setMarketGroup] = useState(''), [metadata, setMetadata] = useState([]), [question, setQuestion] = useState(''), [rules, setRules] = useState('');
  useEffect(() => {
    if (!client) return;
    let active = true;
    client.auth.getSession().then(({data}) => { if (active) setSession(data.session); });
    const {data} = client.auth.onAuthStateChange((_event, next) => { setSession(next); if (!next) { setGroups([]); setInvitations([]); setMetadata([]); setMarketGroup(''); } });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [client]);
  // Supabase sessions belong to the wallet that signed them.
  useEffect(() => {
    if (!client || !session) return;
    const provider = window.phantom?.solana;
    if (!provider) return;
    const endSession = () => { void client.auth.signOut(); };
    provider.on('accountChanged', endSession);
    provider.on('disconnect', endSession);
    return () => {
      provider.removeListener('accountChanged', endSession);
      provider.removeListener('disconnect', endSession);
    };
  }, [client, session]);
  async function signIn() {
    if (!window.phantom?.solana) { setMessage('Install Phantom to sign in.'); return; }
    try { const {error} = await client.auth.signInWithWeb3({chain: 'solana', statement: 'Sign in to Oddex.', wallet: window.phantom.solana}); if (error) throw error; setMessage(''); }
    catch { setMessage('Sign-in failed or was cancelled.'); }
  }
  async function refresh() {
    const api = createGroupClient({url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, accessToken: session.access_token});
    const [nextGroups, nextInvitations] = await Promise.all([api.listGroups(), api.listInvitations()]);
    setGroups(nextGroups); setInvitations(nextInvitations); return api;
  }
  async function createGroup(event) {
    event.preventDefault();
    try { const api = await refresh(); await api.createGroup(name, session.user.id); setName(''); await refresh(); setMessage('Group created.'); }
    catch { setMessage('Could not create group. Check the database setup.'); }
  }
  async function invite(event) {
    event.preventDefault();
    try {
      const api = await refresh();
      await api.invite(inviteGroup, recipient.trim(), session.user.id, new Date(Date.now() + 7 * 86400000).toISOString());
      setRecipient(''); await refresh(); setMessage('Invitation created for this account.');
    } catch { setMessage('Could not create invitation. Check the account ID and your group ownership.'); }
  }
  async function accept(invitationId) {
    try { const api = await refresh(); await api.acceptInvitation(invitationId); await refresh(); setMessage('Invitation accepted.'); }
    catch { setMessage('Could not accept invitation. It may have expired or already been accepted.'); }
  }
  async function revoke(invitationId) {
    try { const api = groupApi(); await api.revokeInvitation(invitationId); await refresh(); setMessage('Invitation revoked.'); }
    catch { setMessage('Could not revoke invitation. It may already have been accepted.'); }
  }
  function groupApi() {
    return createGroupClient({url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, accessToken: session.access_token});
  }
  async function loadMetadata(groupId) {
    if (!groupId) { setMetadata([]); return; }
    setMetadata(await groupApi().listMarkets(groupId));
  }
  async function saveMetadata(event) {
    event.preventDefault();
    if (!marketGroup || !question.trim() || !rules.trim()) { setMessage('Choose a group and provide a question and resolution rules.'); return; }
    try {
      await groupApi().createMarketMetadata(marketGroup, session.user.id, question.trim(), rules.trim());
      setQuestion(''); setRules(''); await loadMetadata(marketGroup); setMessage('Market description saved. No on-chain market was created.');
    } catch { setMessage('Could not save market description. Check your group access and database setup.'); }
  }
  if (!client) return null;
  return <section style={{padding:'1rem',background:'#19271e',color:'white'}} aria-label="Oddex account"><strong>Oddex account</strong>{' '}
    {session ? <><button onClick={() => client.auth.signOut()}>Sign out</button><button onClick={() => refresh().catch(() => setMessage('Could not load groups.'))}>Load my groups</button><form onSubmit={createGroup}><label>Group name <input required maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label><button>Create group</button></form><ul>{groups.map(group => <li key={group.id}>{group.name}</li>)}</ul>
      <p>Your account ID for invitations: <code>{session.user.id}</code></p>
      {groups.some(group => group.owner_id === session.user.id) && <form onSubmit={invite}><label>Group <select required value={inviteGroup} onChange={event => setInviteGroup(event.target.value)}><option value="">Select a group</option>{groups.filter(group => group.owner_id === session.user.id).map(group => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label><label>Friend's account ID <input required value={recipient} onChange={event => setRecipient(event.target.value)} /></label><button>Invite for 7 days</button></form>}
      <h3>Market descriptions</h3><p>These descriptions are stored off-chain. Saving one does not create a market or accept bets.</p>
      <label>Group <select value={marketGroup} onChange={event => { const id = event.target.value; setMarketGroup(id); setMetadata([]); loadMetadata(id).catch(() => setMessage('Could not load market descriptions.')); }}><option value="">Select a group</option>{groups.map(group => <option value={group.id} key={group.id}>{group.name}</option>)}</select></label>
      {marketGroup && <><form onSubmit={saveMetadata}><label>Question <input required maxLength={240} value={question} onChange={event => setQuestion(event.target.value)} /></label><label>Resolution rules <textarea required maxLength={5000} value={rules} onChange={event => setRules(event.target.value)} /></label><button>Save description</button></form><ul>{metadata.filter(item => item.group_id === marketGroup).map(item => <li key={item.id}><strong>{item.question}</strong><p>{item.rules}</p></li>)}</ul></>}
      <h3>Sent invitations</h3><ul>{invitations.filter(invitation => invitation.invited_by === session.user.id && !invitation.accepted_at).map(invitation => <li key={invitation.id}>Account {invitation.invited_user_id} <button onClick={() => revoke(invitation.id)}>Revoke</button></li>)}</ul><h3>Invitations</h3><ul>{invitations.filter(invitation => invitation.invited_user_id === session.user.id).map(invitation => <li key={invitation.id}>Group {invitation.group_id} ? expires {new Date(invitation.expires_at).toLocaleString()} {invitation.accepted_at ? '(accepted)' : <button onClick={() => accept(invitation.id)}>Accept</button>}</li>)}</ul></> : <button onClick={signIn}>Sign in with Phantom</button>}
    <p>Groups are stored separately from the simulated markets below.</p><p role="status">{message}</p></section>;
}

