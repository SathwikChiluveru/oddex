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
    <button className="card market-card" onClick={() => onOpen(market.address)} aria-label={`Open market: ${titleOf(market)}`}>
      <div className="mc-top"><span className={`badge ${phaseTone(phase.key)}`}>{phase.label}</span>{market.position && <span className="badge accent">You're in</span>}</div>
      <h3>{titleOf(market)}</h3>
      <div>
        <div className="odds"><span className="yes">YES {odds.yes}%</span><span className="no">NO {odds.no}%</span></div>
        <div className={`bar ${odds.total === 0n ? 'idle' : ''}`} style={{ marginTop: 8 }}><i style={{ width: `${odds.yes}%` }} /></div>
      </div>
      <div className="mc-foot"><span>{fmtMarco(odds.total)} MARCO pooled</span><Countdown phase={phase} now={now} /></div>
    </button>
  );
}
