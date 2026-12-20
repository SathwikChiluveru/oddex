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
  useEffect(() => {
    if (!client) return;
    let active = true;
    client.auth.getSession().then(({data}) => { if (active) setSession(data.session); });
    const {data} = client.auth.onAuthStateChange((_event, next) => { setSession(next); if (!next) setGroups([]); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [client]);
  async function signIn() {
    if (!window.phantom?.solana) { setMessage('Install Phantom to sign in.'); return; }
    try { const {error} = await client.auth.signInWithWeb3({chain: 'solana', statement: 'Sign in to Oddex.', wallet: window.phantom.solana}); if (error) throw error; setMessage(''); }
    catch { setMessage('Sign-in failed or was cancelled.'); }
  }
  async function refresh() {
    const api = createGroupClient({url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, accessToken: session.access_token});
    setGroups(await api.listGroups()); return api;
  }
  async function createGroup(event) {
    event.preventDefault();
    try { const api = await refresh(); await api.createGroup(name, session.user.id); setName(''); await refresh(); setMessage('Group created.'); }
    catch { setMessage('Could not create group. Check the database setup.'); }
  }
  if (!client) return null;
  return <section style={{padding:'1rem',background:'#19271e',color:'white'}} aria-label="Oddex account"><strong>Oddex account</strong>{' '}
    {session ? <><button onClick={() => client.auth.signOut()}>Sign out</button><button onClick={() => refresh().catch(() => setMessage('Could not load groups.'))}>Load my groups</button><form onSubmit={createGroup}><label>Group name <input required maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label><button>Create group</button></form><ul>{groups.map(group => <li key={group.id}>{group.name}</li>)}</ul></> : <button onClick={signIn}>Sign in with Phantom</button>}
    <p>Groups are stored separately from the simulated markets below.</p><p role="status">{message}</p></section>;
}
