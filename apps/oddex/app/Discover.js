'use client';
import { useMemo, useState } from 'react';
import { useMarkets } from './Markets';
import MarketCard, { titleOf } from './MarketCard';
import { useWallet } from './Wallet';
import { isJudge, oddsPct } from '../lib/chain.mjs';

const FILTERS = [
  ['all', 'All', () => true],
  // Betting is blocked without question text, so only bettable markets count as open.
  ['betting', 'Open for bets', m => m.phase.key === 'betting' && !!m.question],
  ['judging', 'In judging', m => ['closed', 'voting', 'proposal', 'challenge', 'appeal', 'finalize'].includes(m.phase.key)],
  ['draft', 'Drafts', m => m.phase.key === 'draft'],
  ['resolved', 'Resolved', m => m.phase.key === 'resolved'],
];
const FILTER_HELP = { judging: 'In judging: betting has closed. Judges are voting, or the outcome is in its challenge or appeal window.' };

export default function Discover({ onOpen, onCreate }) {
  const { markets, loading, positionsLoaded, error, reload, now } = useMarkets();
  const { session, supabase, signIn, address } = useWallet();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  // Archived: resolved with no stake, or no question text, unless the user has a stake or role in it.
  const isArchived = m => {
    if (!positionsLoaded || m.position || (address && (m.account.creator?.toString() === address || isJudge(m.account, address)))) return false;
    return !m.question || (m.phase.key === 'resolved' && oddsPct(m.account).total === 0n);
  };
  // Drafts are a creator-only workflow: the chip appears only once this wallet has created a market.
  const hasCreated = !!address && markets.some(m => m.account.creator?.toString() === address);
  const archivedCount = useMemo(() => markets.filter(isArchived).length, [markets, address, positionsLoaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = useMemo(() => showArchived ? markets : markets.filter(m => !isArchived(m)), [markets, showArchived, address, positionsLoaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    const test = FILTERS.find(f => f[0] === filter)[2], q = query.trim().toLowerCase();
    return visible.filter(m => test(m) && (!q || titleOf(m).toLowerCase().includes(q) || m.address.toLowerCase().includes(q)));
  }, [visible, filter, query]);
  const onlyArchived = !loading && markets.length > 0 && archivedCount === markets.length && !showArchived;
  return (
    <>
      <div className="view-head">
        <div><h1>Discover</h1><p>Live markets on Solana devnet. Pick a side, stake MARCO, and let your friends' judges settle it.</p></div>
        <div className="discover-actions"><button className="btn btn-ghost" onClick={reload}>Refresh</button>{!onlyArchived && <button className="btn btn-primary" onClick={onCreate}>Create market</button>}</div>
      </div>
      <details className="discover-help"><summary>How do markets settle?</summary><p>Friends selected as judges vote on the outcome. A market marked invalid refunds eligible bets. Archived markets are hidden by default but never deleted.</p></details>
      {!loading && !onlyArchived && markets.some(m => !m.question) && !session && supabase && (
        <div className="notice" role="status">
          Some questions are only available to group members. Sign in to see questions shared with your groups; older test markets may still be unavailable.{' '}
          <button className="btn btn-ghost" onClick={signIn}>Sign in</button>
        </div>
      )}
      <div className="filters">
        <div className="filter-options">{FILTERS.filter(([id]) => id !== 'draft' || hasCreated).map(([id, label, test]) => <button key={id} className={`pill ${filter === id ? 'on' : ''}`} title={FILTER_HELP[id]} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} {visible.length ? `· ${visible.filter(test).length}` : ''}</button>)}</div>
        <span className="filter-scroll-hint">Swipe to see all filters</span>
        <input className="input search" placeholder="Search questions…" aria-label="Search markets" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {archivedCount > 0 && <div className="archive-bar"><button className="pill" aria-pressed={showArchived} onClick={() => setShowArchived(v => !v)}>{showArchived ? `Hide archived (${archivedCount})` : `Show archived (${archivedCount})`}</button><span>Archived: older test markets and resolved markets with no bets.<span className="archive-long"> Counts exclude {archivedCount} archived {archivedCount === 1 ? 'market' : 'markets'}.</span></span></div>}
      {error && <div className="notice err" role="status">{error}</div>}
      {loading && !markets.length ? (
        <div className="grid">{[0, 1, 2].map(i => <div key={i} className="skeleton" style={{ height: 190 }} />)}</div>
      ) : error && !markets.length ? (
        <div className="empty"><h3>Markets unavailable</h3><p>We couldn’t load markets. Check your connection and try again.</p><button className="btn btn-primary" onClick={reload}>Try again</button></div>
      ) : onlyArchived ? (
        <div className="empty"><h3>No active markets yet</h3><p>{archivedCount} {archivedCount === 1 ? 'market is' : 'markets are'} archived or hidden{!session && supabase && markets.some(m => !m.question) ? '; sign in to see questions shared with your groups' : ''}. Start a fresh one for your friends.</p>
          {!session && supabase && markets.some(m => !m.question)
            ? <><button className="btn btn-primary" onClick={signIn}>Sign in</button><button className="link" onClick={onCreate}>or create a market</button></>
            : <button className="btn btn-primary" onClick={onCreate}>Create a market</button>}
        </div>
      ) : shown.length ? (
        <div className="grid">{[...shown.filter(m => m.question), ...shown.filter(m => !m.question)].map(m => <MarketCard key={m.address} market={m} now={now} onOpen={onOpen} />)}</div>
      ) : (
        <div className="empty">
          <h3>{filter === 'betting' && !query ? 'No markets open for bets' : markets.length ? 'Nothing matches' : 'No markets yet'}</h3>
          <p>{filter === 'betting' && !query ? 'Start a new market for your friend group.' : markets.length ? 'Try another filter or search.' : 'Be the first: create a market for your friend group.'}</p>
          {(query || filter !== 'all') && <button className="btn btn-ghost" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters and search</button>}
          {(!markets.length || (filter === 'betting' && !query)) && <button className="btn btn-primary" onClick={onCreate}>Create a market</button>}
        </div>
      )}
    </>
  );
}
