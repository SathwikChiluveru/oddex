'use client';
import { useMemo, useState } from 'react';
import { useMarkets } from './Markets';
import MarketCard, { titleOf } from './MarketCard';

const FILTERS = [
  ['all', 'All', () => true],
  ['betting', 'Open for bets', m => m.phase.key === 'betting'],
  ['judging', 'In judging', m => ['closed', 'voting', 'proposal', 'challenge', 'appeal', 'finalize'].includes(m.phase.key)],
  ['draft', 'Drafts', m => m.phase.key === 'draft'],
  ['resolved', 'Resolved', m => m.phase.key === 'resolved'],
];

export default function Discover({ onOpen, onCreate }) {
  const { markets, loading, error, reload, now } = useMarkets();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const test = FILTERS.find(f => f[0] === filter)[2], q = query.trim().toLowerCase();
    return markets.filter(m => test(m) && (!q || titleOf(m).toLowerCase().includes(q) || m.address.toLowerCase().startsWith(q)));
  }, [markets, filter, query]);
  return (
    <>
      <div className="view-head">
        <div><h2>Discover</h2><p>Live markets on Solana devnet. Pick a side, stake MARCO, and let your friends' judges settle it.</p></div>
        <button className="btn btn-ghost" onClick={reload}>Refresh</button>
      </div>
      <div className="filters">
        {FILTERS.map(([id, label, test]) => <button key={id} className={`pill ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>{label} {markets.length ? `· ${markets.filter(test).length}` : ''}</button>)}
        <input className="input search" placeholder="Search questions…" aria-label="Search markets" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {error && <div className="notice err" role="status">{error}</div>}
      {loading && !markets.length ? (
        <div className="grid">{[0, 1, 2].map(i => <div key={i} className="skeleton" style={{ height: 190 }} />)}</div>
      ) : shown.length ? (
        <div className="grid">{shown.map(m => <MarketCard key={m.address} market={m} now={now} onOpen={onOpen} />)}</div>
      ) : (
        <div className="empty">
          <h3>{markets.length ? 'Nothing matches' : 'No markets yet'}</h3>
          <p>{markets.length ? 'Try another filter or search.' : 'Be the first: create a market for your friend group.'}</p>
          {!markets.length && <button className="btn btn-primary" onClick={onCreate}>Create the first market</button>}
        </div>
      )}
    </>
  );
}
