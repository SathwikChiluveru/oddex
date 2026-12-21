import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSettlement } from './plan.mjs';
const base = { open: true, result: 0, proposed: 0, challenged: false, votingClosesAt: 10n, challengeClosesAt: 20n, appealClosesAt: 30n };
test('proposes only during the proposal window and refunds expired proposals via finalize', () => {
  assert.equal(planSettlement(base, 9n), null);
  assert.equal(planSettlement(base, 10n), 'propose');
  assert.equal(planSettlement(base, 19n), 'propose');
  assert.equal(planSettlement(base, 20n), 'finalize');
});
test('respects challenge and appeal deadlines', () => {
  const proposed = {...base, proposed: 1};
  assert.equal(planSettlement(proposed, 19n), null);
  assert.equal(planSettlement(proposed, 20n), 'finalize');
  const challenged = {...proposed, challenged: true};
  assert.equal(planSettlement(challenged, 29n), null);
  assert.equal(planSettlement(challenged, 30n), 'finalize');
});
test('ignores closed and settled markets and rejects wrong timestamp types', () => {
  assert.equal(planSettlement({...base, open:false}, 100n), null);
  assert.equal(planSettlement({...base, result:1}, 100n), null);
  assert.throws(() => planSettlement(base, 1), TypeError);
});
