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

import { readFileSync } from 'node:fs';
import { Keypair, PublicKey } from '@solana/web3.js';
import { fieldOffset, discoveryFilters, discoverAndProcess } from './worker.mjs';
const idl = JSON.parse(readFileSync(new URL('../oddex/public/oddex-market-idl.json', import.meta.url), 'utf8'));

test('discovery filters are computed from the IDL layout', () => {
  assert.equal(fieldOffset(idl, 'Market', 'mint'), 40);
  assert.equal(fieldOffset(idl, 'Market', 'open'), 421);
  assert.equal(fieldOffset(idl, 'Market', 'result'), 422);
  const mint = Keypair.generate().publicKey;
  const filters = discoveryFilters(idl, mint);
  assert.deepEqual(filters.map(f => f.memcmp.offset), [40, 421, 422]);
  assert.equal(filters[0].memcmp.bytes, mint.toBase58());
  assert.equal(filters[1].memcmp.bytes, '2'); // base58 of byte 1
  assert.equal(filters[2].memcmp.bytes, '1'); // base58 of byte 0
});

function discoveryHarness() {
  const programId = Keypair.generate().publicKey, mint = Keypair.generate().publicKey;
  const calls = [], infos = [], errors = [], filterArgs = [];
  const n = x => ({ toString: () => String(x) });
  const vaultFor = key => PublicKey.findProgramAddressSync([Buffer.from('vault'), key.toBuffer()], programId)[0];
  const markets = new Map();
  const add = (over = {}) => {
    const publicKey = Keypair.generate().publicKey;
    const account = { mint, vault: vaultFor(publicKey), open: true, result: 0, proposed: 0, challenged: false, pools: [n(5), n(3)], votingClosesAt: n(10), challengeClosesAt: n(20), appealClosesAt: n(30), ...over };
    markets.set(publicKey.toString(), account);
    return publicKey;
  };
  const program = {
    idl, programId,
    account: { market: { all: async filters => { filterArgs.push(filters); return [...markets].map(([k, account]) => ({ publicKey: new PublicKey(k), account })); }, fetch: async key => { if (key.toString() === harness.failFetch) throw Error('offline'); return markets.get(key.toString()); } } },
    methods: Object.fromEntries(['propose', 'finalize'].map(name => [name, () => ({ accounts: ({ market }) => ({ rpc: async () => { calls.push(`${name}:${market.toString()}`); return 'sig'; } }) })])),
  };
  const harness = { program, mint, add, calls, infos, errors, filterArgs, n, failFetch: null, log: { info: m => infos.push(m), error: m => errors.push(m) } };
  return harness;
}

test('discovery submits only due, safe markets', async () => {
  const h = discoveryHarness();
  const due = h.add();                                              // voting closed -> propose
  const early = h.add({ votingClosesAt: h.n(99), challengeClosesAt: h.n(199), appealClosesAt: h.n(299) }); // not due
  const wrongMint = h.add({ mint: Keypair.generate().publicKey }); // untrusted mint
  const wrongVault = h.add({ vault: Keypair.generate().publicKey }); // spoofed vault
  const empty = h.add({ pools: [h.n(0), h.n(0)] });                // nobody to pay
  const oneSided = h.add({ pools: [h.n(4), h.n(0)] });             // still needs resolving for refunds
  const result = await discoverAndProcess({ program: h.program, now: 15n, mint: h.mint, log: h.log });
  assert.deepEqual(h.calls.sort(), [`propose:${due}`, `propose:${oneSided}`].sort());
  assert.equal(result.found, 6); assert.equal(result.sent, 2); assert.deepEqual(h.errors, []);
  assert.deepEqual(h.filterArgs[0].map(f => f.memcmp.offset), [40, 421, 422]);
  for (const skipped of [early, wrongMint, wrongVault, empty]) assert.ok(!h.calls.some(c => c.endsWith(skipped.toString())));
});

test('discovery caps transactions per poll, defers the rest, and survives a failing market', async () => {
  const h = discoveryHarness();
  const keys = [h.add(), h.add(), h.add(), h.add()];
  h.failFetch = keys[0].toString();
  const result = await discoverAndProcess({ program: h.program, now: 15n, mint: h.mint, maxActions: 2, log: h.log });
  assert.equal(h.errors.length, 1);
  assert.equal(result.sent, 2); assert.equal(result.due, 4);
  assert.ok(h.infos.some(m => m.includes('deferred')));
  h.calls.length = 0; h.failFetch = null;
  const second = await discoverAndProcess({ program: h.program, now: 15n, mint: h.mint, maxActions: 10, allowedMarkets: [keys[1], keys[2]], log: h.log });
  assert.equal(second.sent, 2); // an allowlist narrows discovery
  assert.deepEqual(h.calls.sort(), [`propose:${keys[1]}`, `propose:${keys[2]}`].sort());
});

test('discovery refuses to run without a trusted mint', async () => {
  const h = discoveryHarness();
  await assert.rejects(() => discoverAndProcess({ program: h.program, now: 1n, log: h.log }), /trusted mint/);
});

test('offsets match when the IDL has been converted by a real Anchor Program', async () => {
  const anchor = (await import('@coral-xyz/anchor')).default;
  const { Connection } = await import('@solana/web3.js');
  const program = new anchor.Program(JSON.parse(JSON.stringify(idl)), new anchor.AnchorProvider(new Connection('http://127.0.0.1:1'), new anchor.Wallet(Keypair.generate()), {}));
  assert.equal(program.idl.types[0].name, 'market');
  assert.deepEqual(discoveryFilters(program.idl, Keypair.generate().publicKey).map(f => f.memcmp.offset), [40, 421, 422]);
});
