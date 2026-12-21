import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processMarkets } from './worker.mjs';
test('submits only eligible transitions and continues after a failed market', async () => {
  const calls = [], errors = [];
  const ids = ['a','b','c'].map(id => ({toString: () => id}));
  const state = { open: true, result: 0, proposed: 0, challenged: false, votingClosesAt: 5, challengeClosesAt: 10, appealClosesAt: 15 };
  const program = { account: { market: { all: async () => ids.map(publicKey => ({publicKey})), fetch: async id => { if (id === ids[1]) throw Error('offline'); return id === ids[2] ? {...state, result: 1} : state; } } }, methods: { propose: () => ({ accounts: ({market}) => ({rpc: async () => {calls.push(market.toString()); return 'sig';}})}) } };
  await processMarkets({program, now: 6n, allowedMarkets: new Set(['a','b','c']), log: {info() {}, error: x => errors.push(x)}});
  assert.deepEqual(calls, ['a']); assert.equal(errors.length, 1);
});

