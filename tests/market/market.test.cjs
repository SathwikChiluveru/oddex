const assert = require('node:assert/strict');
const anchor = require('@coral-xyz/anchor');
const spl = require('@solana/spl-token');
const {Keypair, PublicKey} = require('@solana/web3.js');

describe('Oddex market validator lifecycle', function () {
  this.timeout(120000);
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.OddexMarkets;
  const payer = provider.wallet.payer;
  const judges = Array.from({length: 6}, () => Keypair.generate());
  const market = Keypair.generate();
  let mint, vault, vaultAuthority, source, position, closes, voteStart, voteEnd, challengeEnd, appealEnd;
  const bn = x => new anchor.BN(x.toString());
  async function chainTime() {
    const slot = await provider.connection.getSlot('confirmed');
    return await provider.connection.getBlockTime(slot);
  }
  async function waitUntil(deadline) {
    const limit = Date.now() + 60000;
    while (Date.now() < limit) {
      const now = await chainTime();
      if (now !== null && now >= deadline) return;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    throw new Error(`Validator clock did not reach ${deadline}`);
  }
  before(async function () {
    assert.ok(program, 'Configure a unique local program ID in Anchor.toml and declare_id before running');
    mint = await spl.createMint(provider.connection, payer, payer.publicKey, null, 6);
    source = await spl.createAccount(provider.connection, payer, mint, payer.publicKey, Keypair.generate());
    await spl.mintTo(provider.connection, payer, mint, source, payer, 1000n);
    await spl.setAuthority(provider.connection, payer, mint, payer, spl.AuthorityType.MintTokens, null);
    [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), market.publicKey.toBuffer()], program.programId);
    [vaultAuthority] = PublicKey.findProgramAddressSync([Buffer.from('vault-authority'), market.publicKey.toBuffer()], program.programId);
    [position] = PublicKey.findProgramAddressSync([Buffer.from('position'), market.publicKey.toBuffer(), payer.publicKey.toBuffer()], program.programId);
    const now = await chainTime();
    closes = now + 12; voteStart = closes + 2; voteEnd = voteStart + 8;
    challengeEnd = voteEnd + 8; appealEnd = challengeEnd + 8;
    await program.methods.createDraft(Array(32).fill(7), judges.slice(0,3).map(x=>x.publicKey), judges.slice(3).map(x=>x.publicKey), bn(closes), bn(voteStart), bn(voteEnd), bn(challengeEnd), bn(appealEnd), bn(100))
      .accounts({market: market.publicKey, creator: payer.publicKey, mint, vault, vaultAuthority, tokenProgram: spl.TOKEN_PROGRAM_ID}).signers([market]).rpc();
  });
  it('requires all six judges before opening and rejects unauthorized acceptance', async function () {
    await assert.rejects(() => program.methods.openMarket().accounts({market: market.publicKey, creator: payer.publicKey}).rpc());
    await assert.rejects(() => program.methods.acceptJudge().accounts({market: market.publicKey, judge: payer.publicKey}).rpc());
    for (let i = 0; i < 6; i++) {
      const method = i < 3 ? program.methods.acceptJudge() : program.methods.acceptAppealJudge();
      await method.accounts({market: market.publicKey, judge: judges[i].publicKey}).signers([judges[i]]).rpc();
    }
    await program.methods.openMarket().accounts({market: market.publicKey, creator: payer.publicKey}).rpc();
  });
  it('escrows bets, enforces the cap and rejects premature voting', async function () {
    const accounts = {market: market.publicKey, position, bettor: payer.publicKey, source, vault, tokenProgram: spl.TOKEN_PROGRAM_ID};
    const unrelatedVault = await spl.createAccount(provider.connection, payer, mint, payer.publicKey, Keypair.generate());
    await assert.rejects(() => program.methods.placeBet(0, bn(1)).accounts({...accounts, vault: unrelatedVault}).rpc());
    assert.equal((await spl.getAccount(provider.connection, unrelatedVault)).amount, 0n);
    await program.methods.placeBet(0, bn(40)).accounts(accounts).rpc();
    await program.methods.placeBet(1, bn(30)).accounts(accounts).rpc();
    await assert.rejects(() => program.methods.placeBet(0, bn(31)).accounts(accounts).rpc());
    await assert.rejects(() => program.methods.vote(1).accounts({market: market.publicKey, judge: judges[0].publicKey}).signers([judges[0]]).rpc());
    assert.equal((await spl.getAccount(provider.connection, vault)).amount, 70n);
  });
  it('settles a judge majority and rejects repeat claims and redirected payouts', async function () {
    await waitUntil(voteStart);
    for (const judge of judges.slice(0,2)) await program.methods.vote(1).accounts({market: market.publicKey, judge: judge.publicKey}).signers([judge]).rpc();
    await assert.rejects(() => program.methods.vote(1).accounts({market: market.publicKey, judge: judges[0].publicKey}).signers([judges[0]]).rpc());
    await waitUntil(voteEnd);
    const { processMarkets } = await import('../../apps/worker/worker.mjs');
    const workerErrors = [];
    const log = { info() {}, error: message => workerErrors.push(message) };
    await processMarkets({ program, now: BigInt(await chainTime()), allowedMarkets: [market.publicKey], log });
    assert.deepEqual(workerErrors, []);
    const proposed = await program.account.market.fetch(market.publicKey);
    await waitUntil(proposed.challengeClosesAt.toNumber());
    await processMarkets({ program, now: BigInt(await chainTime()), allowedMarkets: [market.publicKey], log });
    assert.deepEqual(workerErrors, []);
    assert.notEqual((await program.account.market.fetch(market.publicKey)).result, 0);
    const stranger = Keypair.generate();
    const wrongDestination = await spl.createAccount(provider.connection, payer, mint, stranger.publicKey, Keypair.generate());
    const accounts = {market: market.publicKey, position, owner: payer.publicKey, destination: source, vault, vaultAuthority, tokenProgram: spl.TOKEN_PROGRAM_ID};
    await assert.rejects(() => program.methods.claim().accounts({...accounts, destination: wrongDestination}).rpc());
    await program.methods.claim().accounts(accounts).rpc();
    assert.equal((await spl.getAccount(provider.connection, source)).amount, 1000n);
    assert.equal((await spl.getAccount(provider.connection, vault)).amount, 0n);
    await assert.rejects(() => program.methods.claim().accounts(accounts).rpc());
  });
});
