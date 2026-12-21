'use client';
import { useEffect, useState } from 'react';
import { useWallet } from '../Wallet';

export const MARCO_DECIMALS = 6;
export const VOTE_LABELS = { 1: 'YES', 2: 'NO', 3: 'INVALID' };
export const RESULT_TEXT = { 0: 'Pending', 1: 'YES won', 2: 'NO won', 3: 'Invalid (refunds)' };

export const explorerTx = sig => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = addr => `https://explorer.solana.com/address/${addr}?cluster=devnet`;
export const shortAddr = a => { const s = String(a); return s.length > 12 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s; };

// Anchor returns BN values; plain numbers are safe for unix seconds and small counts.
export const num = v => (v === undefined || v === null ? 0 : typeof v === 'number' ? v : Number(v.toString()));
export const keyStrings = list => (list || []).map(k => k.toString());

export function marcoToUnits(text) {
  const clean = String(text).trim();
  if (!/^\d+(\.\d{1,6})?$/.test(clean)) throw new Error('Enter an amount like 25 or 12.5 (up to 6 decimals).');
  const [whole, fraction = ''] = clean.split('.');
  const units = BigInt(whole) * 10n ** 6n + BigInt((fraction + '000000').slice(0, 6));
  if (units <= 0n) throw new Error('The stake limit must be more than zero.');
  return units;
}

export function unitsToMarco(units) {
  const n = BigInt(units.toString());
  const whole = n / 10n ** 6n, frac = (n % 10n ** 6n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole.toLocaleString('en-US')}.${frac}` : whole.toLocaleString('en-US');
}

// A clock that ticks once a second so countdowns stay live.
export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => clearInterval(t); }, []);
  return now;
}

export function duration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export const formatWhen = sec => new Date(sec * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// Turn wallet, RPC and Anchor errors into sentences a friend can act on.
export function friendlyError(error) {
  const raw = String(error?.message || error || '');
  const logs = Array.isArray(error?.logs) ? error.logs.join(' ') : '';
  const text = `${raw} ${logs} ${error?.error?.errorCode?.code || ''}`;
  const table = [
    [/User rejected|rejected the request|cancel|denied|declined/i, 'You cancelled the request in your wallet.'],
    [/JudgesNotReady/i, 'All six judges must accept before the market can open.'],
    [/DeadlinePassed/i, 'The deadline for this step has passed.'],
    [/AlreadyAccepted/i, 'This role was already accepted.'],
    [/AlreadyOpen/i, 'This market is already open.'],
    [/NotJudge/i, 'This wallet is not a judge on that market.'],
    [/AlreadyVoted/i, 'You have already voted on this market.'],
    [/VotingClosed/i, 'Voting is not open for this market right now.'],
    [/InvalidDeadlines?/i, 'The deadlines are not in a valid order.'],
    [/InvalidJudges/i, 'The six judge addresses must all be different and valid.'],
    [/UnsafeMint/i, 'This token mint is not allowed.'],
    [/Attempt to debit an account but found no record|insufficient (funds|lamports)|0x1\b/i, 'Your wallet does not have enough devnet SOL for the fees. Add a little devnet SOL and try again.'],
    [/429|Too Many Requests/i, 'The public devnet network is busy. Wait a few seconds and try again.'],
    [/Blockhash not found|block height exceeded/i, 'The network took too long to confirm. Please try again.'],
    [/Connect Phantom|Wallet not connected/i, 'Connect your wallet first.'],
  ];
  for (const [pattern, message] of table) if (pattern.test(text)) return message;
  return raw && raw.length < 160 ? raw : 'Something went wrong. Please try again.';
}

export function CopyButton({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="tb-copy" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ } }}>{done ? 'Copied ✓' : label}</button>;
}

export function ConnectPrompt({ title = 'Connect your wallet', body = 'Connect Phantom (on Devnet) to use this tab.' }) {
  const { connect, notice } = useWallet();
  return (
    <div className="tb-gate card">
      <div className="tb-gate-icon" aria-hidden="true">◎</div>
      <h3>{title}</h3>
      <p>{body}</p>
      <button type="button" className="btn btn-primary tb-btn" onClick={connect}>Connect wallet</button>
      {notice && <p className="tb-note tb-err" role="status">{notice}</p>}
    </div>
  );
}

export function Skeleton({ rows = 3 }) {
  return <div className="tb-skels" aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton tb-skel" />)}</div>;
}

export function Banner({ kind = 'info', children }) {
  if (!children) return null;
  return <div className={`notice ${kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : ''} tb-banner tb-banner-${kind}`} role={kind === 'err' ? 'alert' : 'status'}>{children}</div>;
}
