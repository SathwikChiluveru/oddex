'use client';
import { useMemo, useState } from 'react';
import { useMarkets } from './Markets';
import MarketCard, { titleOf } from './MarketCard';
import { useWallet } from './Wallet';

const FILTERS = [
  ['all', 'All', () => true],
  ['betting', 'Open for bets', m => m.phase.key === 'betting'],
  ['judging', 'In judging', m => ['closed', 'voting', 'proposal', 'challenge', 'appeal', 'finalize'].includes(m.phase.key)],
  ['draft', 'Drafts', m => m.phase.key === 'draft'],
  ['resolved', 'Resolved', m => m.phase.key === 'resolved'],
];

export default function Discover({ onOpen, onCreate }) {
  const { markets, loading, error, reload, now } = useMarkets();
  const { session, supabase, signIn } = useWallet();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [showUnavailable, setShowUnavailable] = useState(false);
  const unavailableCount = markets.filter(m => !m.question).length;
  const shown = useMemo(() => {
    const test = FILTERS.find(f => f[0] === filter)[2], q = query.trim().toLowerCase();
    return markets.filter(m => (showUnavailable || m.question) && test(m) && (!q || titleOf(m).toLowerCase().includes(q) || m.address.toLowerCase().includes(q)));
  }, [markets, filter, query, showUnavailable]);
  return (
    <>
      <div className="view-head">
        <div><h2>Discover</h2><p>Live markets on Solana devnet. Pick a side, stake MARCO, and let your friends' judges settle it.</p></div>
        <div className="discover-actions"><button className="btn btn-ghost" onClick={reload}>Refresh</button><button className="btn btn-primary" onClick={onCreate}>Create market</button></div>
      </div>
      <details className="discover-help"><summary>How do markets settle?</summary><p>Friends selected as judges vote on the outcome. A market marked invalid refunds eligible bets. Question text may be unavailable for older test markets.</p></details>
      {!loading && markets.some(m => !m.question) && !session && supabase && (
        <div className="notice" role="status">
          Some questions are only available to group members. Sign in to see questions shared with your groups; older test markets may still be unavailable.{' '}
          <button className="btn btn-ghost" onClick={signIn}>Sign in</button>
        </div>
      )}
      <div className="filters">
        <div className="filter-options">{FILTERS.map(([id, label, test]) => <button key={id} className={`pill ${filter === id ? 'on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} {markets.length ? `· ${markets.filter(m => (showUnavailable || m.question) && test(m)).length}` : ''}</button>)}</div>
        <span className="filter-scroll-hint">Swipe to see all filters</span>
        <input className="input search" placeholder="Search questions…" aria-label="Search markets" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {unavailableCount > 0 && <div className="notice" role="status">{unavailableCount} {unavailableCount === 1 ? 'market has' : 'markets have'} no available question text. Filter counts include {showUnavailable ? 'all markets' : 'only markets with questions'}.{' '}<button className="btn btn-ghost" aria-pressed={showUnavailable} onClick={() => setShowUnavailable(value => !value)}>{showUnavailable ? 'Hide unavailable markets' : 'Show unavailable markets'}</button></div>}
      {error && <div className="notice err" role="status">{error}</div>}
      {loading && !markets.length ? (
        <div className="grid">{[0, 1, 2].map(i => <div key={i} className="skeleton" style={{ height: 190 }} />)}</div>
      ) : error && !markets.length ? (
        <div className="empty"><h3>Markets unavailable</h3><p>We couldn’t load markets. Check your connection and try again.</p><button className="btn btn-primary" onClick={reload}>Try again</button></div>
      ) : shown.length ? (
        <div className="grid">{shown.map(m => <MarketCard key={m.address} market={m} now={now} onOpen={onOpen} />)}</div>
      ) : (
        <div className="empty">
          <h3>{filter === 'betting' && !query ? 'No markets open for bets' : !showUnavailable && markets.length > 0 && unavailableCount === markets.length && !query && filter === 'all' ? 'No questions available' : markets.length ? 'Nothing matches' : 'No markets yet'}</h3>
          <p>{!showUnavailable && unavailableCount === markets.length && markets.length > 0 && !query && filter === 'all' ? 'Create a market for your friends, or show unavailable markets for their settlement details.' : filter === 'betting' && !query ? 'Start a new market for your friend group.' : markets.length ? 'Try another filter or search.' : 'Be the first: create a market for your friend group.'}</p>
          {(query || filter !== 'all') && <button className="btn btn-ghost" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters and search</button>}
          {(!markets.length || (filter === 'betting' && !query) || (!showUnavailable && unavailableCount === markets.length && !query && filter === 'all')) && <button className="btn btn-primary" onClick={onCreate}>Create a market</button>}
        </div>
      )}
    </>
  );
}
