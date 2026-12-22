'use client';
import { useWallet } from './Wallet';
import { useMarkets } from './Markets';
import { phaseTone, titleOf } from './MarketCard';
import { fmtMarco, RESULT_LABELS } from '../lib/chain.mjs';
import { claimable, useActions, ResultNotice } from './MarketDetail';

export default function Portfolio({ onOpen, onDiscover }) {
  const { address, connect } = useWallet();
  const { markets, loading } = useMarkets();
  const { busy, result, run } = useActions();
  if (!address) return <div className="empty"><h3>Connect your wallet</h3><p>See every market you've bet on, and claim your winnings.</p><button className="btn btn-primary" onClick={connect}>Connect wallet</button></div>;
  const mine = markets.filter(m => m.position);
  const total = mine.reduce((sum, m) => sum + BigInt(m.position.stakes[0].toString()) + BigInt(m.position.stakes[1].toString()), 0n);
  const toClaim = mine.reduce((sum, m) => sum + claimable(m.account, m.position), 0n);
  return (
    <>
      <div className="view-head"><div><h1>My Bets</h1><p>Every market where your wallet has a stake.</p></div></div>
      {mine.length > 0 && <div className="kv" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}><div><small>Markets</small><b>{mine.length}</b></div><div><small>Total staked</small><b>{fmtMarco(total)} MARCO</b></div><div><small>Ready to claim</small><b>{fmtMarco(toClaim)} MARCO</b></div></div>}
      <ResultNotice result={result} />
      {loading && !mine.length ? <div className="skeleton" style={{ height: 110 }} /> : !mine.length ? (
        <div className="empty"><h3>No bets yet</h3><p>Find a market you have an opinion about.</p><button className="btn btn-primary" onClick={onDiscover}>Browse markets</button></div>
      ) : mine.map(m => {
        const owed = claimable(m.account, m.position), p = m.phase, lost = p.key === 'resolved' && p.result !== 3 && !m.position.claimed && owed === 0n;
        return (
          <div className="card bet-row" key={m.address}>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ cursor: 'pointer' }} onClick={() => onOpen(m.address)}>{titleOf(m)}</h3>
              <div className="bet-meta"><span className={`badge ${phaseTone(p.key)}`}>{p.label}</span><span>{fmtMarco(m.position.stakes[0])} on YES · {fmtMarco(m.position.stakes[1])} on NO</span>{m.position.claimed && <span className="badge good">Claimed</span>}{lost && <span className="badge bad">Lost</span>}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-ghost" onClick={() => onOpen(m.address)}>View</button>
              {p.key === 'resolved' && !m.position.claimed && !lost && <button className="btn btn-primary" disabled={busy} onClick={() => run(`Claimed ${fmtMarco(owed)} MARCO.`, (client, dest) => client.claim(m.address, dest))}>Claim {fmtMarco(owed)}</button>}
            </div>
          </div>
        );
      })}
      <span hidden>{RESULT_LABELS[0]}</span>
    </>
  );
}
