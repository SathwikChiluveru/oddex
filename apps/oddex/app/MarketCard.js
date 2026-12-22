'use client';
import { oddsPct, fmtMarco, fmtCountdown, marketLabel } from '../lib/chain.mjs';

export const phaseTone = key => ({ betting: 'accent', voting: 'warn', proposal: 'warn', challenge: 'warn', appeal: 'warn', finalize: 'warn', closed: '', draft: '', resolved: 'good' }[key] ?? '');
export const titleOf = marketLabel;

export function Countdown({ phase, now }) {
  if (!phase.nextDeadline) return null;
  return <span>{fmtCountdown(phase.nextDeadline - now)} left</span>;
}

export default function MarketCard({ market, now, onOpen }) {
  const { account, phase } = market, odds = oddsPct(account);
  if (!market.question) return (
    <button className="market-card-muted" onClick={() => onOpen(market.address)} style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', width: '100%', padding: '8px 12px', background: 'transparent', border: '1px dashed var(--line, #444)', borderRadius: 10, color: 'inherit', opacity: 0.65, font: 'inherit', fontSize: 13, textAlign: 'left', cursor: 'pointer' }} aria-label={`Open market ${market.address.slice(0, 4)} ending ${market.address.slice(-4)}: no question text`}>
      <span>No question text · {market.address.slice(0, 4)}…{market.address.slice(-4)}</span>
      <span className={`badge ${phaseTone(phase.key)}`}>{phase.label}</span>
      <span className="mc-action" aria-hidden="true">{phase.key === 'betting' ? 'Bet ›' : 'View ›'}</span>
    </button>
  );
  return (
    <button className="card market-card" onClick={() => onOpen(market.address)} aria-label={market.question ? `Open market: ${market.question}` : `Open market ${market.address.slice(0, 6)} ending ${market.address.slice(-4)}: question unavailable`}>
      <div className="mc-top"><span className={`badge ${phaseTone(phase.key)}`}>{phase.label}</span>{phase.key === 'draft' && Number(account.bettingClosesAt) <= now && <span className="badge">Expired</span>}{market.position && <span className="badge accent">You're in</span>}</div>
      <h3>{marketLabel(market)}</h3>
      {!market.question && <span className="mc-missing">Market {market.address.slice(0, 6)}…{market.address.slice(-4)} · Question text not found</span>}
      <div>
        {phase.key === 'draft' ? <div className="odds">{[...(account.accepted || []), ...(account.appealAccepted || [])].filter(Boolean).length}/6 judges accepted</div> : odds.total === 0n ? <div className="odds">No bets yet</div> : <><div className="odds"><span className="yes">YES {odds.yes}%</span><span className="no">NO {odds.no}%</span></div>
        <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${odds.yes}%` }} /></div></>}
      </div>
      <div className="mc-foot"><span>{fmtMarco(odds.total)} MARCO pooled</span><span>{phase.key === 'betting' ? (phase.nextDeadline && phase.nextDeadline - now > 0 ? `Closes in ${fmtCountdown(phase.nextDeadline - now)}` : 'Betting closed') : <Countdown phase={phase} now={now} />}</span></div>
      <div className="mc-action" aria-hidden="true">{phase.key === 'betting' ? 'Bet ›' : 'View ›'}</div>
    </button>
  );
}
