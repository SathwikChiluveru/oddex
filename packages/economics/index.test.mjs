import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buyMarco, redeemMarco, reserveSufficient, payout, shouldRefund, allocatePayouts } from './index.mjs';

test('exchange is exactly reversible and enforces redemption increments', () => {
  for (const value of [0n, 1n, 1_000_000_000n, 100_000_000_000n]) {
    assert.equal(redeemMarco(buyMarco(value)), value);
    assert.ok(reserveSufficient(value, buyMarco(value)));
  }
  assert.throws(() => redeemMarco(1n));
  assert.equal(reserveSufficient(2n, 21n), false);
});

test('winners share escrow and rounding cannot overpay', () => {
  assert.deepEqual([100n, 50n, 50n].map(s => payout(s, 200n, 300n)), [150n, 75n, 75n]);
  assert.equal(payout(1n, 3n, 10n) * 3n, 9n);
  assert.throws(() => payout(1n, 0n, 10n));
});

test('one-sided and unbacked winning outcomes refund', () => {
  assert.equal(shouldRefund([10n, 0n], 0), true);
  assert.equal(shouldRefund([10n, 20n, 0n], 2), true);
  assert.equal(shouldRefund([10n, 20n], 1), false);
});


test('cumulative payouts conserve escrow and are deterministic', () => {
  assert.deepEqual(allocatePayouts([1n, 1n, 1n], 10n), [3n, 3n, 4n]);
  for (let total = 1n; total <= 100n; total++) {
    const stakes = [1n, 2n, 3n];
    if (total < 6n) continue;
    const result = allocatePayouts(stakes, total);
    assert.equal(result.reduce((a, b) => a + b, 0n), total);
    assert.ok(result.every((value, i) => value >= stakes[i]));
  }
  assert.throws(() => allocatePayouts([0n], 3n));
});

// Fixed seed makes failures reproducible without an external test dependency.
function randomGenerator(seed) {
  return limit => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % limit;
  };
}

test('mixed trades and transfers preserve full reserve backing', () => {
  const rand = randomGenerator(0x830927);
  const wallets = Array(12).fill(0n);
  const supply = 1_000_000_000_000n;
  let reserve = 0n;
  let vault = supply;
  for (let step = 0; step < 10000; step++) {
    const i = rand(wallets.length);
    const op = rand(3);
    if (op === 0) {
      const lamports = BigInt(rand(100000));
      const units = buyMarco(lamports);
      if (units <= vault) { wallets[i] += units; vault -= units; reserve += lamports; }
    } else if (op === 1) {
      const units = (wallets[i] / 10n) * 10n;
      const redemption = units === 0n ? 0n : BigInt(rand(Number(units / 10n + 1n))) * 10n;
      wallets[i] -= redemption; vault += redemption; reserve -= redeemMarco(redemption);
    } else {
      const j = (i + 1 + rand(wallets.length - 1)) % wallets.length;
      const units = wallets[i] === 0n ? 0n : BigInt(rand(Number(wallets[i] + 1n)));
      wallets[i] -= units; wallets[j] += units;
    }
    const outstanding = wallets.reduce((a, b) => a + b, 0n);
    assert.equal(vault + outstanding, supply);
    assert.equal(reserve * 10n, outstanding);
    assert.ok(reserveSufficient(reserve, outstanding));
  }
});

test('randomized winning allocations conserve every unit', () => {
  const rand = randomGenerator(0x145213);
  for (let iteration = 0; iteration < 5000; iteration++) {
    const stakes = Array.from({ length: 1 + rand(20) }, () => BigInt(rand(10000)));
    const winningPool = stakes.reduce((a, b) => a + b, 0n);
    if (!winningPool) continue;
    const total = winningPool + BigInt(rand(100000));
    const payouts = allocatePayouts(stakes, total);
    assert.equal(payouts.reduce((a, b) => a + b, 0n), total);
    payouts.forEach((value, i) => {
      assert.ok(value >= stakes[i]);
      assert.ok(value >= stakes[i] * total / winningPool);
      assert.ok(value <= (stakes[i] * total + winningPool - 1n) / winningPool);
    });
  }
});
