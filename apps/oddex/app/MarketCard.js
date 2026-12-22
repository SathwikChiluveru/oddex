'use client';
import { oddsPct, fmtMarco, fmtCountdown, fallbackQuestion } from '../lib/chain.mjs';

export const phaseTone = key => ({ betting: 'accent', voting: 'warn', proposal: 'warn', challenge: 'warn', appeal: 'warn', finalize: 'warn', closed: '', draft: '', resolved: 'good' }[key] ?? '');
export const titleOf = market => market.question || fallbackQuestion(market.account.questionHash);

export function Countdown({ phase, now }) {
  if (!phase.nextDeadline) return null;
  return <span>{fmtCountdown(phase.nextDeadline - now)} left</span>;
}

export default function MarketCard({ market, now, onOpen }) {
  const { account, phase } = market, odds = oddsPct(account);
  return (
    <button className="card market-card" onClick={() => onOpen(market.address)} aria-label={market.question ? `Open market: ${market.question}` : `Open market ${market.address.slice(0, 6)} ending ${market.address.slice(-4)}: question unavailable`}>
      <div className="mc-top"><span className={`badge ${phaseTone(phase.key)}`}>{phase.label}</span>{market.position && <span className="badge accent">You're in</span>}</div>
      <h3>{market.question || 'Question unavailable'}</h3>
      {!market.question && <span className="mc-missing">Market {market.address.slice(0, 6)}…{market.address.slice(-4)} · Question text not found</span>}
      <div>
        {odds.total === 0n ? <div className="odds">No bets yet</div> : <><div className="odds"><span className="yes">YES {odds.yes}%</span><span className="no">NO {odds.no}%</span></div>
        <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${odds.yes}%` }} /></div></>}
      </div>
      <div className="mc-foot"><span>{fmtMarco(odds.total)} MARCO pooled</span><span>{phase.key === 'betting' ? (phase.nextDeadline && phase.nextDeadline - now > 0 ? `Closes in ${fmtCountdown(phase.nextDeadline - now)}` : 'Betting closed') : <Countdown phase={phase} now={now} />}</span></div>
      <div className="mc-action" aria-hidden="true">{phase.key === 'betting' ? 'Bet ›' : 'View ›'}</div>
    </button>
  );
}
