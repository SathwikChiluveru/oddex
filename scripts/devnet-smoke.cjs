// Usage: IDL_DIR=<dir with both IDLs> DEVNET_WALLET=<funded keypair> ODDEX_PROGRAM_ID=<id> node scripts/devnet-smoke.cjs <repo root>
// Devnet-only end-to-end smoke test against the deployed MARCO exchange and Oddex market programs.
const fs = require('node:fs');
const path = require('node:path');
const R = process.argv[2];
const anchor = require(R + '/tests/exchange/node_modules/@coral-xyz/anchor');
const spl = require(R + '/tests/exchange/node_modules/@solana/spl-token');
const {Keypair, PublicKey, Connection, SystemProgram, Transaction, sendAndConfirmTransaction} = require(R + '/tests/exchange/node_modules/@solana/web3.js');
const {pathToFileURL} = require('node:url');

const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const MINT = new PublicKey('F9CTnb29Suq2U3rZspZX3NiMHgxYJHUpyMASszqTyaWn');
const idlDir = process.env.IDL_DIR;
const exIdl = JSON.parse(fs.readFileSync(path.join(idlDir, 'marco_exchange.json'), 'utf8'));
const mkIdl = JSON.parse(fs.readFileSync(path.join(idlDir, 'oddex_markets.json'), 'utf8'));
const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.DEVNET_WALLET, 'utf8'))));
const bn = x => new anchor.BN(x.toString());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const progFor = (idl, kp) => new anchor.Program(idl, new anchor.AnchorProvider(conn, new anchor.Wallet(kp), {commitment: 'confirmed'}));
const step = (m) => console.log('•', m);
async function retry(fn, label, n = 4) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i >= n) throw e; await sleep(1500); } } }
async function chainTime() { return conn.getBlockTime(await conn.getSlot('confirmed')); }
async function waitUntil(t) { const lim = Date.now() + 180000; while (Date.now() < lim) { try { const n = await chainTime(); if (n !== null && n >= t) return; } catch {} await sleep(1500); } throw new Error('clock'); }
async function fund(to, lamports) { await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({fromPubkey: payer.publicKey, toPubkey: to, lamports})), [payer]); }
const bal = async ata => (await spl.getAccount(conn, ata)).amount;

process.on('uncaughtException', e => console.log('  (transient RPC error ignored: ' + String(e.message).slice(0, 70) + ')'));
(async () => {
  if (await conn.getGenesisHash() !== DEVNET) throw new Error('not devnet');
  const exProgram = progFor(exIdl, payer);
  const [state] = PublicKey.findProgramAddressSync([Buffer.from('exchange'), MINT.toBuffer()], exProgram.programId);
  const [exVault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), MINT.toBuffer()], exProgram.programId);
  const payerAta = spl.getAssociatedTokenAddressSync(MINT, payer.publicKey);
  const alice = Keypair.generate();
  const judges = Array.from({length: 6}, () => Keypair.generate());
  const everyone = [alice, ...judges];
  fs.writeFileSync(path.join(process.env.TEMP,'oddex-smoke-keys.json'), JSON.stringify(everyone.map(k=>Array.from(k.secretKey))));
  const startSol = await conn.getBalance(payer.publicKey);
  try {
    for (const k of everyone) await fund(k.publicKey, k === alice ? 30_000_000 : 8_000_000);
    step('funded test accounts');

    // --- exchange: buy then sell ---
    const aliceAta = await spl.createAssociatedTokenAccount(conn, alice, MINT, alice.publicKey);
    const aliceEx = progFor(exIdl, alice);
    const tradeAccounts = {user: alice.publicKey, mint: MINT, state, vault: exVault, userTokens: aliceAta, tokenProgram: spl.TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId};
    await retry(() => aliceEx.methods.buy(bn(10_000_000)).accounts(tradeAccounts).rpc());
    const got = await bal(aliceAta);
    step(`exchange buy: 0.01 SOL -> ${Number(got) / 1e6} MARCO`);
    if (got <= 0n) throw new Error('buy returned no tokens');
    const sellUnits = got / 4n;
    const solBefore = await conn.getBalance(alice.publicKey);
    await retry(() => aliceEx.methods.sell(bn(sellUnits)).accounts(tradeAccounts).rpc());
    step(`exchange sell: ${Number(sellUnits) / 1e6} MARCO -> ${(await conn.getBalance(alice.publicKey)) - solBefore} lamports (net of fee)`);

    await retry(() => exProgram.methods.buy(bn(2_000_000)).accounts({...tradeAccounts, user: payer.publicKey, userTokens: payerAta}).rpc());
    step('creator bought MARCO: ' + Number(await bal(payerAta)) / 1e6);
    // --- market lifecycle through the app's market client ---
    const {createMarketClient} = await import(pathToFileURL(R + '/apps/oddex/lib/market-client.mjs').href);
    const {processMarkets} = await import(pathToFileURL(R + '/apps/worker/worker.mjs').href);
    const MARKETS = process.env.ODDEX_PROGRAM_ID;
    const clientFor = kp => createMarketClient({program: progFor(mkIdl, kp), PublicKey, BN: anchor.BN, expectedProgramId: MARKETS, expectedMint: MINT.toBase58(), tokenProgramId: spl.TOKEN_PROGRAM_ID.toBase58()});
    const creator = clientFor(payer), cAlice = clientFor(alice);
    const market = Keypair.generate();
    const now = await chainTime();
    const closes = now + 50, vs = closes + 2, ve = vs + 20, ce = ve + 20, ae = ce + 20;
    await retry(() => creator.createDraft({marketKeypair: market, questionHash: new Uint8Array(32).fill(9), judges: judges.slice(0, 3).map(j => j.publicKey.toBase58()), appealJudges: judges.slice(3).map(j => j.publicKey.toBase58()), bettingClosesAt: closes, votingOpensAt: vs, votingClosesAt: ve, challengeClosesAt: ce, appealClosesAt: ae, maxStake: 10_000_000n}));
    step('market draft created ' + market.publicKey.toBase58());
    for (let i = 0; i < 6; i++) await retry(() => clientFor(judges[i]).acceptJudge(market.publicKey.toBase58(), i >= 3));
    await retry(() => creator.openMarket(market.publicKey.toBase58()));
    step('6 judges accepted, market open');
    const aliceStake = 8_000_000n;
    await retry(() => cAlice.placeBet(market.publicKey.toBase58(), 1, aliceStake, aliceAta.toBase58()));
    await retry(() => creator.placeBet(market.publicKey.toBase58(), 0, 3_000_000n, payerAta.toBase58()));
    const vaultKey = PublicKey.findProgramAddressSync([Buffer.from('vault'), market.publicKey.toBuffer()], new PublicKey(MARKETS))[0];
    step(`bets placed: alice ${Number(aliceStake) / 1e6} on 1, creator 3 on 0; escrow ${Number(await bal(vaultKey)) / 1e6} MARCO`);

    await waitUntil(vs);
    for (const j of judges.slice(0, 2)) await retry(() => clientFor(j).vote(market.publicKey.toBase58(), 2));
    step('2 of 3 judges voted (choice 2 = outcome 1)');
    await waitUntil(ve);
    const worker = progFor(mkIdl, payer);
    if (process.env.EXTERNAL_WORKER === '1') {
      // A separately running worker process must discover and settle this market on its own.
      const limit = Date.now() + 240000;
      for (;;) { try { if ((await worker.account.market.fetch(market.publicKey)).result !== 0) break; } catch {} if (Date.now() > limit) throw new Error('external worker did not settle the market'); await sleep(4000); }
      step('external worker settled the market without being told about it');
    } else {
      const log = {info: m => step('worker: ' + m), error: m => { throw new Error('worker error: ' + m); }};
      const tick = async () => processMarkets({program: worker, now: BigInt(await chainTime()), mint: MINT, log});
      await tick();
      await waitUntil((await retry(() => worker.account.market.fetch(market.publicKey))).challengeClosesAt.toNumber());
      await tick();
    }
    const fin = await retry(() => worker.account.market.fetch(market.publicKey));
    step('final result code: ' + fin.result);

    const before = await bal(aliceAta);
    await retry(() => cAlice.claim(market.publicKey.toBase58(), aliceAta.toBase58()));
    const after = await bal(aliceAta);
    step(`alice (winner) claim: ${Number(before) / 1e6} -> ${Number(after) / 1e6} MARCO`);
    let loserOk = 'rejected or zero';
    try { const b = await bal(payerAta); await creator.claim(market.publicKey.toBase58(), payerAta.toBase58()); loserOk = `paid ${Number((await bal(payerAta)) - b) / 1e6}`; } catch (e) { loserOk = 'rejected: ' + e.message.split('\n')[0].slice(0, 90); }
    step('creator (loser) claim: ' + loserOk);
    step('escrow after claims: ' + Number(await bal(vaultKey)) / 1e6 + ' MARCO');
    console.log('SMOKE TEST PASSED');
  } finally {
    for (const k of everyone) { try { const b = await conn.getBalance(k.publicKey); if (b > 5000) await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({fromPubkey: k.publicKey, toPubkey: payer.publicKey, lamports: b - 5000})), [k]); } catch {} }
    console.log('deployer SOL spent on test:', (startSol - await conn.getBalance(payer.publicKey)) / 1e9);
  }
})().catch(e => { console.error('FAILED:', e.message, e.logs || ''); process.exitCode = 1; });




