// Pure helpers for reading Oddex market accounts. No React, no network.
import { PublicKey } from '@solana/web3.js';

export const RESULT_LABELS = { 0: 'Unresolved', 1: 'YES', 2: 'NO', 3: 'INVALID' };
export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const DECIMALS = 6;
const U64_MAX = 18446744073709551615n;

// --- SHA-256 (synchronous, so callers need no await) --------------------------------
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
export function sha256(bytes) {
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const length = bytes.length, padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
  padded.set(bytes); padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((length * 8) / 2 ** 32)); view.setUint32(padded.length - 4, (length * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32), outView = new DataView(out.buffer);
  h.forEach((value, i) => outView.setUint32(i * 4, value));
  return out;
}

// The on-chain market stores only this hash; the text lives off-chain (Supabase market_metadata).
export function questionHashFor(question, rules) {
  return sha256(new TextEncoder().encode(`${String(question).trim()}\n${String(rules).trim()}`));
}
export const hashHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

// --- account helpers ----------------------------------------------------------------
// Anchor camelCases account fields; accept snake_case too so raw objects work in tests.
const read = (account, camel) => account[camel] ?? account[camel.replace(/[A-Z]/g, c => '_' + c.toLowerCase())];
const num = value => Number(value?.toString?.() ?? value ?? 0);
const big = value => BigInt(value?.toString?.() ?? value ?? 0);

export function phaseOf(account, nowSec) {
  const result = num(read(account, 'result')), proposed = num(read(account, 'proposed'));
  const open = Boolean(read(account, 'open')), challenged = Boolean(read(account, 'challenged'));
  const bet = num(read(account, 'bettingClosesAt')), vOpen = num(read(account, 'votingOpensAt')), vClose = num(read(account, 'votingClosesAt'));
  const chal = num(read(account, 'challengeClosesAt')), app = num(read(account, 'appealClosesAt'));
  const make = (key, label, nextDeadline = null, action = null) => ({ key, label, nextDeadline, result, action });
  if (result !== 0) return make('resolved', `Resolved · ${RESULT_LABELS[result]}`);
  if (!open) return make('draft', 'Draft');
  if (nowSec < bet) return make('betting', 'Betting open', bet);
  if (nowSec < vOpen) return make('closed', 'Betting closed', vOpen);
  if (nowSec < vClose) return make('voting', 'Judges voting', vClose);
  if (proposed === 0) {
    if (nowSec >= chal) return make('finalize', 'Ready to finalize', null, 'finalize');
    return make('proposal', 'Awaiting proposal', chal, 'propose');
  }
  if (challenged) return nowSec >= app ? make('finalize', 'Ready to finalize', null, 'finalize') : make('appeal', 'Appeal vote', app);
  return nowSec >= chal ? make('finalize', 'Ready to finalize', null, 'finalize') : make('challenge', 'Challenge window', chal);
}

export const PHASE_ORDER = ['draft', 'betting', 'voting', 'challenge', 'appeal', 'resolved'];
// Where a phase sits on the timeline shown in the detail view.
export function timelineIndex(phase) {
  return { draft: 0, betting: 1, closed: 1, voting: 2, proposal: 3, challenge: 3, appeal: 4, finalize: 4, resolved: 5 }[phase.key];
}

export function pools(account) { const p = read(account, 'pools'); return [big(p[0]), big(p[1])]; }
export function maxStake(account) { return big(read(account, 'maxStake')); }
export function oddsPct(account) {
  const [yes, no] = pools(account), total = yes + no;
  if (total === 0n) return { yes: 50, no: 50, total };
  const yesPct = Number((yes * 1000n) / total) / 10;
  return { yes: Math.round(yesPct), no: 100 - Math.round(yesPct), total };
}
// Rough payout if the staked side wins: your share of the final pool. Indicative only.
export function estimatePayout(account, outcome, stake) {
  const [yes, no] = pools(account), side = outcome === 0 ? yes : no, total = yes + no + stake;
  return (stake * total) / (side + stake);
}

export function fmtMarco(baseUnits, maxDecimals = DECIMALS) {
  const value = big(baseUnits), scale = 10n ** BigInt(DECIMALS);
  const whole = (value / scale).toLocaleString('en-US'), fraction = (value % scale).toString().padStart(DECIMALS, '0').slice(0, maxDecimals).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}
export function toBaseUnits(text) {
  const input = String(text ?? '').trim();
  if (!/^\d+(\.\d{1,6})?$/.test(input)) throw new RangeError('Enter an amount with at most 6 decimals.');
  const [whole, fraction = ''] = input.split('.');
  const units = BigInt(whole) * 10n ** BigInt(DECIMALS) + BigInt(fraction.padEnd(DECIMALS, '0'));
  if (units > U64_MAX) throw new RangeError('Amount is too large.');
  return units;
}

export function ataFor(mint, owner) {
  return PublicKey.findProgramAddressSync([new PublicKey(owner).toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), new PublicKey(mint).toBuffer()], ATA_PROGRAM_ID)[0];
}
export function positionAddress(programId, market, owner) {
  return PublicKey.findProgramAddressSync([new TextEncoder().encode('position'), new PublicKey(market).toBuffer(), new PublicKey(owner).toBuffer()], new PublicKey(programId))[0];
}

export function judgeRole(account, address) {
  if (!address) return null;
  const has = list => (read(account, list) || []).some(key => key.toString() === address);
  return has('judges') ? 'judge' : has('appealJudges') ? 'appeal' : null;
}
export const isJudge = (account, address) => judgeRole(account, address) !== null;

// --- formatting ---------------------------------------------------------------------
export const shortAddr = value => (value ? `${value.slice(0, 4)}…${value.slice(-4)}` : '');
export function fmtCountdown(seconds) {
  if (seconds <= 0) return 'now';
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m`;
  return `${Math.max(1, Math.floor(seconds))}s`;
}
export const marketLabel = market => {
  if (market?.question) return market.question;
  const a = String(market?.address ?? '');
  return `Market ${a.slice(0, 4)}…${a.slice(-4)} (no question text)`;
};
export const fallbackQuestion = hash => `Question #${hashHex(Uint8Array.from(hash)).slice(0, 8)}`;

// Byte offset of Market.mint inside the account (8-byte discriminator + creator pubkey), from the IDL.
export function mintOffset(idl) {
  const same = (a, b) => a.replace(/_/g, '').toLowerCase() === b.toLowerCase();
  const market = idl.types.find(t => same(t.name, 'market') || t.name.endsWith('::Market'));
  let offset = 8;
  for (const field of market.type.fields) {
    if (same(field.name, 'mint')) return offset;
    if (field.type !== 'pubkey') throw new Error('Unexpected field before mint');
    offset += 32;
  }
  throw new Error('mint field not found');
}
