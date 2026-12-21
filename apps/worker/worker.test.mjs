import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processMarkets } from './worker.mjs';
test('submits only eligible transitions and continues after a failed market', async () => {
  const calls = [], errors = [];
  const ids = ['a','b','c'].map(id => ({toString: () => id}));
  const state = { open: true, result: 0, proposed: 0, challenged: false, votingClosesAt: 5, challengeClosesAt: 10, appealClosesAt: 15 };
  const program = { account: { market: { all: async () => ids.map(publicKey => ({publicKey})), fetch: async id => { if (id === ids[1]) throw Error('offline'); return id === ids[2] ? {...state, result: 1} : state; } } }, methods: { propose: () => ({ accounts: ({market}) => ({rpc: async () => {calls.push(market.toString()); return 'sig';}})}) } };
  await processMarkets({program, now: 6n, allowedMarkets: ids, log: {info() {}, error: x => errors.push(x)}});
  assert.deepEqual(calls, ['a']); assert.equal(errors.length, 1);
});



test('Solana RPC client works with the overridden transport', async () => {
  const { createServer } = await import('node:http');
  const { Connection } = await import('@solana/web3.js');
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      const payload = JSON.parse(body);
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ jsonrpc: '2.0', id: payload.id, result: 123 }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const connection = new Connection(`http://127.0.0.1:${server.address().port}`, 'confirmed');
    assert.equal(await connection.getSlot(), 123);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
