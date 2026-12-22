'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '../Wallet';
import { createGroupClient } from '../../lib/groups.mjs';
import { Banner, CopyButton, Skeleton, friendlyError, shortAddr } from './helpers';
import './tabs.css';

const when = iso => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function Groups() {
  const { session, signIn, signOut, address, connect, notice } = useWallet();
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState('');
  const [descriptions, setDescriptions] = useState([]);
  const [banner, setBanner] = useState(null);
  const [newGroup, setNewGroup] = useState('');
  const [friendId, setFriendId] = useState('');
  const [question, setQuestion] = useState('');
  const [rules, setRules] = useState('');
  const [busy, setBusy] = useState('');
  const [panel, setPanel] = useState('desc');

  const userId = session?.user?.id;
  const api = useMemo(() => {
    if (!session?.access_token) return null;
    return createGroupClient({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, accessToken: session.access_token });
  }, [session?.access_token]);

  const refresh = useCallback(async () => {
    if (!api) return;
    const [g, i] = await Promise.all([api.listGroups(), api.listInvitations()]);
    setGroups(g || []); setInvitations(i || []); setLoaded(true);
    setSelected(current => (current && (g || []).some(x => x.id === current) ? current : (g?.[0]?.id || '')));
  }, [api]);

  useEffect(() => {
    if (!api) { setGroups([]); setInvitations([]); setDescriptions([]); setLoaded(false); setSelected(''); return; }
    refresh().catch(() => { setLoaded(true); setBanner({ kind: 'err', text: 'Could not load your groups. Check your connection and try again.' }); });
  }, [api, refresh]);

  useEffect(() => {
    if (!api || !selected) { setDescriptions([]); return; }
    let live = true;
    api.listMarkets(selected).then(list => { if (live) setDescriptions(list || []); }).catch(() => { if (live) setBanner({ kind: 'err', text: 'Could not load market descriptions.' }); });
    return () => { live = false; };
  }, [api, selected]);

  async function doSignIn() {
    setSigningIn(true); setAuthError('');
    try { await signIn(); } catch { setAuthError('Sign-in failed or was cancelled.'); }
    finally { setSigningIn(false); }
  }

  async function act(name, fn, success) {
    setBusy(name); setBanner(null);
    try { await fn(); setBanner({ kind: 'ok', text: success }); }
    catch (e) { setBanner({ kind: 'err', text: typeof e?.message === 'string' && /^Group request failed/.test(e.message) ? 'The request was refused. Check your access and that the details are correct.' : friendlyError(e) }); }
    finally { setBusy(''); }
  }

  const group = groups.find(g => g.id === selected);
  const isOwner = group && group.owner_id === userId;
  const activePanel = isOwner ? panel : 'desc';
  const incoming = invitations.filter(i => i.invited_user_id === userId && !i.accepted_at);
  const sent = invitations.filter(i => i.invited_by === userId && !i.accepted_at && (!selected || i.group_id === selected));

  // ----- signed out -----
  if (!session) {
    return (
      <div className="tb-wrap">
        <div className="tb-head"><h1>Groups</h1></div>
        <div className="tb-gate">
          <div className="tb-gate-icon" aria-hidden="true">✦</div>
          <h3>Your friends, your markets</h3>
          <p>Groups keep market questions private to the people you invite. Sign in with your wallet to create a group, invite friends and share the questions you want them to bet on. Signing in is free and never moves money.</p>
          {address
            ? <button type="button" className="tb-btn tb-btn-primary btn btn-primary" onClick={doSignIn} disabled={signingIn}>{signingIn ? 'Check your wallet…' : 'Sign in with Phantom'}</button>
            : <button type="button" className="tb-btn tb-btn-primary btn btn-primary" onClick={async () => { await connect(); }}>Connect wallet</button>}
          {(authError || notice) && <p className="tb-note tb-err" role="alert">{authError || notice}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="tb-wrap">
      <div className="tb-head">
        <div><h1>Groups</h1><p>Private spaces for you and your friends.</p></div>
        <button type="button" className="tb-btn tb-btn-sm" onClick={() => signOut()}>Sign out</button>
      </div>

      <div className="tb-account"><span>Your account ID (share it so friends can invite you):</span><code>{userId}</code><CopyButton text={userId} /></div>
      <Banner kind={banner?.kind}>{banner?.text}</Banner>

      {incoming.length > 0 && (
        <section className="tb-card tb-stack" aria-label="Invitations for you">
          <div className="tb-card-title"><h3>Invitations for you</h3><span className="tb-badge accent">{incoming.length}</span></div>
          {incoming.map(i => (
            <div className="tb-row" key={i.id}>
              <span>A friend invited you to join a group · expires {when(i.expires_at)}</span><span className="tb-spacer" />
              <button type="button" className="tb-btn tb-btn-primary btn btn-primary tb-btn-sm" disabled={busy === i.id} onClick={() => act(i.id, async () => { await api.acceptInvitation(i.id); await refresh(); }, 'Invitation accepted. The group is now in your list.')}>Accept</button>
            </div>
          ))}
        </section>
      )}

      {!loaded ? <Skeleton rows={2} /> : (
        <div className="tb-groups">
          <div className="tb-stack">
            <div className="tb-card tb-stack">
              <div className="tb-card-title"><h3>Your groups</h3></div>
              {groups.length === 0 ? <p>You are not in a group yet. Create one to get started.</p> : groups.map(g => (
                <button type="button" key={g.id} className="tb-group-btn" aria-pressed={g.id === selected} onClick={() => { setSelected(g.id); setBanner(null); }}>
                  <span>{g.name}</span>{g.owner_id === userId && <span className="tb-badge">Owner</span>}
                </button>
              ))}
            </div>
            <form className="tb-card tb-stack" onSubmit={e => { e.preventDefault(); const name = newGroup.trim(); if (name) act('group', async () => { await api.createGroup(name, userId); setNewGroup(''); await refresh(); }, `Group “${name}” created.`); }}>
              <div className="tb-card-title"><h3>New group</h3></div>
              <label className="tb-field"><span>Group name</span><input className="tb-input input" required maxLength={80} placeholder="Weekend crew" value={newGroup} onChange={e => setNewGroup(e.target.value)} /></label>
              <button type="submit" className="tb-btn tb-btn-primary btn btn-primary" disabled={busy === 'group' || !newGroup.trim()} aria-disabled={busy === 'group' || !newGroup.trim()} aria-describedby={!newGroup.trim() ? 'tb-group-why' : undefined}>{busy === 'group' ? 'Creating…' : 'Create group'}</button>
              {!newGroup.trim() && <p id="tb-group-why" className="tb-note tb-hint">Enter a group name</p>}
            </form>
          </div>

          <div className="tb-stack">
            {!group ? (
              <div className="tb-empty"><h3>Pick or create a group</h3><p>Once you have a group you can invite friends and save the questions you plan to bet on.</p></div>
            ) : (
              <>
                <div className="tb-card tb-stack">
                  <div className="tb-card-title"><h3>{group.name}</h3>{isOwner && <span className="tb-badge accent">You own this group</span>}</div>
                  <div className="tb-seg" role="tablist" aria-label="Group sections" onKeyDown={e => { if (!isOwner || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return; e.preventDefault(); const next = activePanel === 'desc' ? 'invite' : 'desc'; setPanel(next); document.getElementById('grp-tab-' + next)?.focus(); }}>
                    <button type="button" role="tab" id="grp-tab-desc" aria-selected={activePanel === 'desc'} aria-controls="grp-panel-desc" tabIndex={activePanel === 'desc' ? 0 : -1} className="tb-seg-btn" onClick={() => setPanel('desc')}>Descriptions</button>
                    {isOwner && <button type="button" role="tab" id="grp-tab-invite" aria-selected={activePanel === 'invite'} aria-controls="grp-panel-invite" tabIndex={activePanel === 'invite' ? 0 : -1} className="tb-seg-btn" onClick={() => setPanel('invite')}>Invite</button>}
                  </div>
                  {activePanel === 'desc' && (
                  <div className="tb-stack" role="tabpanel" id="grp-panel-desc" aria-labelledby="grp-tab-desc">
                  <p className="tb-hint">Descriptions are stored off-chain and only visible to group members. Saving one does not create a market; use the Create tab for that.</p>
                  <details className="tb-details">
                    <summary>Saved descriptions ({descriptions.length})</summary>
                    <div className="tb-stack">
                      {descriptions.length === 0 ? <p>No descriptions yet.</p> : descriptions.map(d => (
                        <div className="tb-desc" key={d.id}><strong>{d.question}</strong><p>{d.rules}</p><span className="tb-hint">{when(d.created_at)}</span></div>
                      ))}
                    </div>
                  </details>
                  <form className="tb-stack" onSubmit={e => { e.preventDefault(); if (!question.trim() || !rules.trim()) return; act('desc', async () => { await api.createMarketMetadata(selected, userId, question.trim(), rules.trim()); setQuestion(''); setRules(''); setDescriptions(await api.listMarkets(selected)); }, 'Description saved to the group.'); }}>
                    <label className="tb-field"><span>Question</span><input className="tb-input input" required maxLength={240} placeholder="Will Marco be late to dinner?" value={question} onChange={e => setQuestion(e.target.value)} /></label>
                    <label className="tb-field"><span>Resolution rules</span><textarea className="tb-textarea" required maxLength={5000} placeholder="How should the judges decide?" value={rules} onChange={e => setRules(e.target.value)} /></label>
                    <div className="tb-actions"><button type="submit" className="tb-btn tb-btn-primary btn btn-primary" disabled={busy === 'desc' || !question.trim() || !rules.trim()}>{busy === 'desc' ? 'Saving…' : 'Save description'}</button></div>
                  </form>
                  </div>
                  )}

                {isOwner && activePanel === 'invite' && (
                  <form className="tb-stack" role="tabpanel" id="grp-panel-invite" aria-labelledby="grp-tab-invite" onSubmit={e => { e.preventDefault(); const id = friendId.trim(); if (id) act('invite', async () => { await api.invite(selected, id, userId, new Date(Date.now() + 7 * 86400000).toISOString()); setFriendId(''); await refresh(); }, 'Invitation sent. It stays valid for 7 days.'); }}>
                    <label className="tb-field"><span>Friend’s account ID</span><input className="tb-input input" required spellCheck={false} placeholder="Paste the ID they copied from this tab" value={friendId} onChange={e => setFriendId(e.target.value)} /><span className="tb-hint">Ask your friend to sign in here and copy the account ID at the top of the page.</span></label>
                    <div className="tb-actions"><button type="submit" className="tb-btn tb-btn-primary btn btn-primary" disabled={busy === 'invite' || !friendId.trim()}>{busy === 'invite' ? 'Sending…' : 'Invite for 7 days'}</button></div>
                    {sent.length > 0 && (
                      <div className="tb-stack">
                        <h4>Pending invitations</h4>
                        {sent.map(i => (
                          <div className="tb-row" key={i.id}><span className="tb-mono">{shortAddr(i.invited_user_id)}</span><span className="tb-hint">expires {when(i.expires_at)}</span><span className="tb-spacer" />
                            <button type="button" className="tb-btn tb-btn-sm tb-btn-danger" disabled={busy === i.id} onClick={() => act(i.id, async () => { await api.revokeInvitation(i.id); await refresh(); }, 'Invitation revoked.')}>Revoke</button></div>
                        ))}
                      </div>
                    )}
                  </form>
                )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
