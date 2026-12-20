import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buyMarco, redeemMarco, reserveSufficient, payout, shouldRefund } from './index.mjs';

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
