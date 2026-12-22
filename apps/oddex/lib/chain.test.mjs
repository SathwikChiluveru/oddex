import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PublicKey } from '@solana/web3.js';
import { sha256, questionHashFor, phaseOf, fmtMarco, toBaseUnits, ataFor, isJudge, judgeRole, fmtCountdown, oddsPct, estimatePayout, mintOffset, RESULT_LABELS, marketLabel } from './chain.mjs';

const base = { open: true, result: 0, proposed: 0, challenged: false, bettingClosesAt: 100, votingOpensAt: 200, votingClosesAt: 300, challengeClosesAt: 400, appealClosesAt: 500 };

test('sha256 matches node:crypto, including multi-block input', () => {
  for (const text of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1000), 'héllo ✓']) {
    assert.deepEqual(Buffer.from(sha256(new TextEncoder().encode(text))), createHash('sha256').update(text).digest(), text.slice(0, 10));
  }
});
test('questionHashFor trims and joins with a newline', () => {
  assert.deepEqual(Buffer.from(questionHashFor('  Will it rain? ', ' By noon. ')), createHash('sha256').update('Will it rain?\nBy noon.').digest());
  assert.equal(questionHashFor('a', 'b').length, 32);
});
test('phaseOf walks the whole lifecycle', () => {
  assert.equal(phaseOf({ ...base, open: false }, 0).key, 'draft');
  assert.deepEqual([phaseOf(base, 50).key, phaseOf(base, 150).key, phaseOf(base, 250).key], ['betting', 'closed', 'voting']);
  assert.equal(phaseOf(base, 250).nextDeadline, 300);
  const proposal = phaseOf(base, 350); assert.equal(proposal.key, 'proposal'); assert.equal(proposal.action, 'propose');
  assert.equal(phaseOf(base, 400).action, 'finalize');
  assert.equal(phaseOf({ ...base, proposed: 1 }, 350).key, 'challenge');
  assert.equal(phaseOf({ ...base, proposed: 1 }, 400).key, 'finalize');
  assert.equal(phaseOf({ ...base, proposed: 1, challenged: true }, 450).key, 'appeal');
  assert.equal(phaseOf({ ...base, proposed: 1, challenged: true }, 500).key, 'finalize');
  const done = phaseOf({ ...base, result: 3 }, 9999); assert.equal(done.key, 'resolved'); assert.equal(done.result, 3);
});
test('phaseOf accepts BN-like values and snake_case', () => {
  const bn = v => ({ toString: () => String(v) });
  assert.equal(phaseOf({ open: true, result: bn(0), proposed: bn(0), challenged: false, betting_closes_at: bn(100), voting_opens_at: bn(200), voting_closes_at: bn(300), challenge_closes_at: bn(400), appeal_closes_at: bn(500) }, 50).key, 'betting');
});
test('amount conversion is strict', () => {
  assert.equal(toBaseUnits('8'), 8000000n); assert.equal(toBaseUnits('0.000001'), 1n); assert.equal(toBaseUnits(' 1.5 '), 1500000n);
  for (const bad of ['', '-1', '1e3', '1.0000001', 'abc', '1,5', '.5']) assert.throws(() => toBaseUnits(bad), bad);
  assert.throws(() => toBaseUnits('99999999999999999999'));
  assert.equal(fmtMarco(1234567890n), '1,234.56789'); assert.equal(fmtMarco('8000000'), '8'); assert.equal(fmtMarco(1n), '0.000001');
});
test('ataFor matches the SPL associated token address', () => {
  const mint = '3Lqtq7FyzWfnXXMrDkNMZi6GnizLre1D9HD2B61WfaeA', owner = '5YHVPeuuLeetBoM4giUpVX7a6iT7BGcBMYQeqMmGefkW';
  const expected = PublicKey.findProgramAddressSync([new PublicKey(owner).toBuffer(), new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA').toBuffer(), new PublicKey(mint).toBuffer()], new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))[0];
  assert.equal(ataFor(mint, owner).toString(), expected.toString());
});
test('judge roles', () => {
  const key = s => ({ toString: () => s });
  const account = { judges: [key('a'), key('b'), key('c')], appealJudges: [key('d'), key('e'), key('f')] };
  assert.equal(judgeRole(account, 'b'), 'judge'); assert.equal(judgeRole(account, 'e'), 'appeal'); assert.equal(isJudge(account, 'z'), false); assert.equal(isJudge(account, ''), false);
});
test('odds, payout and countdown', () => {
  assert.deepEqual(oddsPct({ pools: [0n, 0n] }), { yes: 50, no: 50, total: 0n });
  const odds = oddsPct({ pools: [3000000n, 1000000n] }); assert.equal(odds.yes, 75); assert.equal(odds.no, 25);
  assert.equal(estimatePayout({ pools: [3000000n, 1000000n] }, 1, 1000000n), 1500000n * 1n + 0n + (1000000n * 5000000n) / 2000000n - 1500000n);
  assert.equal(fmtCountdown(0), 'now'); assert.equal(fmtCountdown(90061), '1d 1h'); assert.equal(fmtCountdown(3700), '1h 1m'); assert.equal(fmtCountdown(30), '30s');
  assert.equal(RESULT_LABELS[3], 'INVALID');
});
test('mintOffset reads the real IDL layout', () => {
  const idl = JSON.parse(readFileSync(new URL('../public/oddex-market-idl.json', import.meta.url), 'utf8'));
  assert.equal(mintOffset(idl), 40);
});
test('marketLabel uses the question, else a short address label', () => {
  assert.equal(marketLabel({ question: 'Will it rain?', address: 'x' }), 'Will it rain?');
  assert.equal(marketLabel({ question: null, address: '4d9BabcdefghijklmnopqrstuvwxyzAB5cZG' }), 'Market 4d9B…5cZG (no question text)');
});
