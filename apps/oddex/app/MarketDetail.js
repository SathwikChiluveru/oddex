'use client';
import { useEffect, useState } from 'react';
import { useWallet, CONFIG } from './Wallet';
import { useMarkets } from './Markets';
import { phaseTone, Countdown } from './MarketCard';
import { oddsPct, fmtMarco, toBaseUnits, estimatePayout, maxStake, timelineIndex, isJudge, shortAddr, marketLabel, RESULT_LABELS } from '../lib/chain.mjs';

const STEPS = ['Draft', 'Betting', 'Voting', 'Challenge', 'Appeal', 'Resolved'];
const STEP_HELP = ['Market is being set up and is not open for bets yet.', 'Pick a side until betting closes.', 'The 3 judges vote YES, NO or INVALID; 2 of 3 decide.', 'Anyone with a stake can dispute the result before this window ends.', 'A second panel of 3 judges re-votes.', 'Anyone can finalize; payouts unlock after.'];
export const explorerTx = sig => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = key => `https://explorer.solana.com/address/${key}?cluster=devnet`;

// Shared by the drawer and My Bets.
export function useActions() {
  const { getClient, marcoAccount, refresh } = useWallet();
  const { reload } = useMarkets();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  async function run(label, task) {
    setBusy(true); setResult(null);
    try {
      const client = await getClient();
      const signature = await task(client, marcoAccount);
      setResult({ ok: true, text: label, signature });
      reload(); refresh();
      setTimeout(() => { reload(); refresh(); }, 4000); // the public RPC can lag a poll behind
      return true;
    } catch (e) {
      const text = e?.message || 'The action failed.';
      setResult({ ok: false, text: /reject|cancel|denied/i.test(text) ? 'You cancelled the request in your wallet.' : text });
    } finally { setBusy(false); }
  }
  return { busy, result, setResult, run };
}

export function ResultNotice({ result }) {
  if (!result) return null;
  return <div className={`notice ${result.ok ? 'ok' : 'err'}`} role="status">{result.text}{result.signature && <> <a href={explorerTx(result.signature)} target="_blank" rel="noreferrer">View transaction ↗</a></>}</div>;
}

// What the connected wallet would receive if the market resolved now (indicative).
export function claimable(account, position) {
  const result = Number(account.result);
  if (!result || !position || position.claimed) return 0n;
  const stakes = [BigInt(position.stakes[0].toString()), BigInt(position.stakes[1].toString())];
  if (result === 3) return stakes[0] + stakes[1];
  const pool = BigInt(account.pools[result - 1].toString()), total = BigInt(account.pools[0].toString()) + BigInt(account.pools[1].toString());
  return pool === 0n ? 0n : (stakes[result - 1] * total) / pool;
}

export default function MarketDetail({ address: marketAddress, onClose, onGoCreate }) {
  const { markets, now, loading } = useMarkets();
  const { address, marco, connect, marcoAccount } = useWallet();
  const { busy, result, setResult, run } = useActions();
  const [side, setSide] = useState(0);
  const [amount, setAmount] = useState('');
  const market = markets.find(m => m.address === marketAddress);

  useEffect(() => {
    const previous = document.activeElement;
    const drawer = document.querySelector('.drawer');
    const focusable = () => [...drawer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    (focusable()[0] || drawer).focus();
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { e.preventDefault(); drawer.focus(); return; }
      if (e.shiftKey && (document.activeElement === items[0] || !drawer.contains(document.activeElement))) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [onClose]);

  if (!market) {
    return (<><div className="scrim" onClick={onClose} /><aside className="drawer" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Market details"><div className="drawer-top"><span /><button className="close" onClick={onClose} aria-label="Close">×</button></div>{loading ? <div className="skeleton" style={{ height: 240 }} /> : <div className="empty"><h3>Market not found</h3><p>It may belong to a different token or not exist on devnet.</p></div>}</aside></>);
  }
  const { account, phase, position } = market, odds = oddsPct(account), cap = maxStake(account);
  const staked = position ? BigInt(position.stakes[0].toString()) + BigInt(position.stakes[1].toString()) : 0n;
  const remaining = cap > staked ? cap - staked : 0n;
  const balance = marco === null ? null : toBaseUnitsSafe(marco);
  const maxBet = balance === null ? remaining : balance < remaining ? balance : remaining;
  const judge = isJudge(account, address);
  let units = 0n, amountError = '';
  if (amount) { try { units = toBaseUnits(amount); if (units === 0n) amountError = 'Enter more than 0.'; else if (units > remaining) amountError = `Over your cap (${fmtMarco(remaining)} MARCO left).`; else if (balance !== null && units > balance) amountError = 'Not enough MARCO.'; } catch (e) { amountError = e.message; } }
  const idx = phase.key === 'finalize' ? 5 : timelineIndex(phase); // ready to finalize: every earlier stage is done, Resolved is next
  const owed = claimable(account, position);
  const winningStake = position && phase.result && phase.result !== 3 ? BigInt(position.stakes[phase.result - 1].toString()) : 0n;

  async function bet() { if (await run(`Bet placed: ${fmtMarco(units)} MARCO on ${side === 0 ? 'YES' : 'NO'}.`, client => client.placeBet(market.address, side, units, marcoAccount))) setAmount(''); }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Market details">
        <div className="drawer-top">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><span className={`badge ${phaseTone(phase.key)}`}>{phase.label}</span>{phase.key === 'draft' && Number(account.bettingClosesAt) <= now && <span className="badge">Expired</span>}{judge && <span className="badge">You're a judge</span>}</div>
          <button className="close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <h2>{marketLabel(market)}</h2>
        {!market.question ? <p className="hint">{address ? "This market isn't linked to any of your groups, so its question can't be shown." : 'The question text is unavailable. Sign in to its group or ask the creator for the market details before betting.'}</p> : market.rules ? <p className="rules">{market.rules}</p> : <p className="hint">No additional rules are available for this market.</p>}

        <div className="timeline" aria-label="Market progress">{STEPS.map((s, i) => <div key={s} className={`step ${i < idx ? 'done' : i === idx ? 'now' : ''}`} title={STEP_HELP[i]}>{s}</div>)}</div>
        {STEP_HELP[idx] && <p className="hint">{STEPS[idx]}: {STEP_HELP[idx]}</p>}
        {phase.nextDeadline && <p className="hint">Next deadline: <b><Countdown phase={phase} now={now} /></b> · {new Date(phase.nextDeadline * 1000).toLocaleString()}</p>}

        {phase.key === 'draft' ? null : odds.total === 0n ? <p className="hint">No bets yet. Odds appear after the first bet.</p> : <div className="odds"><span className="yes">YES {odds.yes}%</span><span className="no">NO {odds.no}%</span></div>}
        {phase.key !== 'draft' && odds.total !== 0n && <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${odds.yes}%` }} /></div>}
        <div className="kv">
          {phase.key !== 'draft' && <div><small>YES pool</small><b>{fmtMarco(account.pools[0])} MARCO</b></div>}
          {phase.key !== 'draft' && <div><small>NO pool</small><b>{fmtMarco(account.pools[1])} MARCO</b></div>}
          {phase.key !== 'draft' && <div><small>Stake cap per person</small><b>{fmtMarco(cap)} MARCO</b></div>}
          {phase.key !== 'draft' && <div><small>Your stake</small><b>{position ? `${fmtMarco(position.stakes[0])} YES · ${fmtMarco(position.stakes[1])} NO` : '—'}</b></div>}
        </div>

        {phase.key === 'betting' && (
          <div className="card">
            <h4 style={{ marginBottom: 12 }}>Place a bet</h4>
            {!market.question ? <p className="hint">Betting is unavailable until the question can be displayed.</p> : judge ? <p className="hint">Judges can't bet on markets they judge.</p> : !address ? <button className="btn btn-primary btn-block" onClick={connect}>Connect wallet to bet</button> : (
              <>
                <div className="side-toggle">
                  <button disabled={busy} className={`yes ${side === 0 ? 'on' : ''}`} aria-pressed={side === 0} onClick={() => setSide(0)}>YES</button>
                  <button disabled={busy} className={`no ${side === 1 ? 'on' : ''}`} aria-pressed={side === 1} onClick={() => setSide(1)}>NO</button>
                </div>
                <div className="field"><label htmlFor="market-bet-amount">Amount (MARCO)</label>
                  <span className="amount-row"><input id="market-bet-amount" className="input" inputMode="decimal" placeholder="0.00" value={amount} disabled={busy} aria-invalid={Boolean(amountError)} aria-describedby={amountError ? 'market-bet-error' : undefined} onChange={e => setAmount(e.target.value)} /><button type="button" className="max" disabled={busy} onClick={() => setAmount(fmtMarco(maxBet, 6).replace(/,/g, ''))}>MAX</button></span>
                </div>
                <p className="hint">Balance {marco === null ? '…' : marco} MARCO · {fmtMarco(remaining)} MARCO left under your cap{units > 0n && !amountError ? <> · If {side === 0 ? 'YES' : 'NO'} wins you'd get ≈ <b>{fmtMarco(estimatePayout(account, side, units))}</b> MARCO</> : null}</p>
                {amountError && <p id="market-bet-error" role="alert" className="hint" style={{ color: 'var(--bad)' }}>{amountError}</p>}
                {marco !== null && Number(marco) === 0 && <p className="hint">You have no MARCO yet. {CONFIG.marcoUrl ? <a style={{ color: 'var(--accent)', fontWeight: 700 }} href={CONFIG.marcoUrl}>Get MARCO ↗</a> : 'Ask your group where to get devnet MARCO.'}</p>}
                <button className="btn btn-primary btn-block" disabled={busy || !amount || Boolean(amountError) || units === 0n} onClick={bet}>{busy ? 'Waiting for wallet…' : `Bet ${amount || ''} on ${side === 0 ? 'YES' : 'NO'}`}</button>
              </>
            )}
          </div>
        )}
        {phase.key === 'draft' && <div className="card"><p className="hint">{Number(account.bettingClosesAt) <= now ? 'Betting closed before all six judges accepted, so this market can no longer open.' : <>Waiting for all six judges to accept before betting can open. {judge ? 'Accept your role in the Judge tab.' : ''}</>}</p></div>}
        {['closed', 'voting', 'challenge', 'appeal'].includes(phase.key) && <div className="card"><p className="hint">{phase.key === 'closed' ? 'Betting has closed. Judges vote once the voting window opens.' : phase.key === 'voting' ? 'The judges are voting. A 2-of-3 majority decides the outcome.' : phase.key === 'challenge' ? 'An outcome was proposed. Participants may challenge it before this window ends.' : 'The outcome was challenged. The appeal judges are voting.'}</p></div>}
        {phase.action && (
          <div className="card">
            {phase.key === 'finalize' && <p className="hint" style={{ marginBottom: 12 }}>Ready to finalize: all deadlines have passed. Anyone can finalize it to pay out.</p>}
            <p className="hint" style={{ marginBottom: 12 }}>{phase.action === 'propose' ? 'Voting is over. Anyone can propose the outcome — a settlement worker normally does this for you.' : 'All deadlines have passed. Anyone can finalize the market — a settlement worker normally does this for you.'}</p>
            {address ? <button className="btn btn-primary" disabled={busy} onClick={() => run(phase.action === 'propose' ? 'Outcome proposed.' : 'Market finalized.', client => client.advance(market.address, phase.action))}>{busy ? 'Waiting for wallet…' : phase.action === 'propose' ? 'Propose outcome' : 'Finalize market'}</button> : <button className="btn btn-primary" onClick={connect}>Connect wallet</button>}
          </div>
        )}
        {phase.key === 'resolved' && (
          <div className="card">
            <h4>Result: {RESULT_LABELS[phase.result]}</h4>
            {!position ? <p className="hint" style={{ marginTop: 8 }}>You had no stake in this market.</p>
              : position.claimed ? <p className="hint" style={{ marginTop: 8 }}>You've already claimed.</p>
              : phase.result !== 3 && winningStake === 0n ? <p className="hint" style={{ marginTop: 8 }}>Your side lost. Nothing to claim.</p>
              : <><p className="hint" style={{ margin: '8px 0 12px' }}>{phase.result === 3 ? 'Invalid market: your stake is refunded.' : 'You won!'} You can claim <b>{fmtMarco(owed)}</b> MARCO.</p><button className="btn btn-primary" disabled={busy} onClick={() => run(`Claimed ${fmtMarco(owed)} MARCO.`, (client, dest) => client.claim(market.address, dest))}>{busy ? 'Waiting for wallet…' : `Claim ${fmtMarco(owed)} MARCO`}</button></>}
          </div>
        )}
        <ResultNotice result={result} />
        <ul className="addr-list">
          <li><span className="muted">Market</span><a className="mono" href={explorerAddr(market.address)} target="_blank" rel="noreferrer">{shortAddr(market.address)} ↗</a></li>
          <li><span className="muted">Creator</span><a className="mono" href={explorerAddr(account.creator.toString())} target="_blank" rel="noreferrer">{shortAddr(account.creator.toString())} ↗</a></li>
        </ul>
        <span hidden onClick={onGoCreate} />
      </aside>
    </>
  );
}

function toBaseUnitsSafe(text) { try { return toBaseUnits(text); } catch { return null; } }
