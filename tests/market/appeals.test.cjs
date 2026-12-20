const assert = require('node:assert/strict');
const anchor = require('@coral-xyz/anchor');
const spl = require('@solana/spl-token');
const {Keypair, PublicKey} = require('@solana/web3.js');

describe('Oddex appeals and timeout refunds', function () {
  this.timeout(180000);
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.OddexMarkets;
  const payer = provider.wallet.payer;
  const bn = n => new anchor.BN(n.toString());
  async function chainTime() {
    return provider.connection.getBlockTime(await provider.connection.getSlot('confirmed'));
  }
  async function waitUntil(deadline) {
    const limit = Date.now() + 90000;
    while (Date.now() < limit) {
      const now = await chainTime();
      if (now !== null && now >= deadline) return;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    throw new Error(`Validator clock did not reach ${deadline}`);
  }
  async function fixture() {
    const judges = Array.from({length: 6}, () => Keypair.generate());
    const market = Keypair.generate();
    const mint = await spl.createMint(provider.connection, payer, payer.publicKey, null, 6);
    const source = await spl.createAccount(provider.connection, payer, mint, payer.publicKey);
    await spl.mintTo(provider.connection, payer, mint, source, payer, 1000n);
    await spl.setAuthority(provider.connection, payer, mint, payer, spl.AuthorityType.MintTokens, null);
    const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), market.publicKey.toBuffer()], program.programId);
    const [vaultAuthority] = PublicKey.findProgramAddressSync([Buffer.from('vault-authority'), market.publicKey.toBuffer()], program.programId);
    const [position] = PublicKey.findProgramAddressSync([Buffer.from('position'), market.publicKey.toBuffer(), payer.publicKey.toBuffer()], program.programId);
    const now = await chainTime();
    const closes = now + 12, voteStart = closes + 1, voteEnd = voteStart + 7, challengeEnd = voteEnd + 7, appealEnd = challengeEnd + 7;
    await program.methods.createDraft(Array(32).fill(8), judges.slice(0,3).map(x => x.publicKey), judges.slice(3).map(x => x.publicKey), bn(closes), bn(voteStart), bn(voteEnd), bn(challengeEnd), bn(appealEnd), bn(100))
      .accounts({market: market.publicKey, creator: payer.publicKey, mint, vault, vaultAuthority, tokenProgram: spl.TOKEN_PROGRAM_ID}).signers([market]).rpc();
    for (let i = 0; i < judges.length; i++) {
      const accept = i < 3 ? program.methods.acceptJudge() : program.methods.acceptAppealJudge();
      await accept.accounts({market: market.publicKey, judge: judges[i].publicKey}).signers([judges[i]]).rpc();
    }
    await program.methods.openMarket().accounts({market: market.publicKey, creator: payer.publicKey}).rpc();
    const betAccounts = {market: market.publicKey, position, bettor: payer.publicKey, source, vault, tokenProgram: spl.TOKEN_PROGRAM_ID};
    await program.methods.placeBet(0, bn(40)).accounts(betAccounts).rpc();
    await program.methods.placeBet(1, bn(30)).accounts(betAccounts).rpc();
    return {judges, market: market.publicKey, source, vault, vaultAuthority, position, voteStart, voteEnd, challengeEnd};
  }
  function claimAccounts(f) {
    return {market: f.market, position: f.position, owner: payer.publicKey, destination: f.source, vault: f.vault, vaultAuthority: f.vaultAuthority, tokenProgram: spl.TOKEN_PROGRAM_ID};
  }
  it('refunds a market with no proposal after the deadline', async function () {
    const f = await fixture();
    await waitUntil(f.challengeEnd);
    await program.methods.finalize().accounts({market: f.market}).rpc();
    assert.equal((await program.account.market.fetch(f.market)).result, 3);
    await program.methods.claim().accounts(claimAccounts(f)).rpc();
    assert.equal((await spl.getAccount(provider.connection, f.source)).amount, 1000n);
    assert.equal((await spl.getAccount(provider.connection, f.vault)).amount, 0n);
  });
  it('allows a participant to challenge and the appeal judges to change the result', async function () {
    const f = await fixture();
    await waitUntil(f.voteStart);
    for (const judge of f.judges.slice(0, 2)) {
      await program.methods.vote(1).accounts({market: f.market, judge: judge.publicKey}).signers([judge]).rpc();
    }
    await waitUntil(f.voteEnd + 2);
    await program.methods.propose().accounts({market: f.market}).rpc();
    await program.methods.challenge().accounts({market: f.market, position: f.position, participant: payer.publicKey}).rpc();
    await assert.rejects(() => program.methods.finalize().accounts({market: f.market}).rpc());
    let state = await program.account.market.fetch(f.market);
    assert.ok(state.challengeClosesAt.toNumber() >= f.challengeEnd + 2, "delayed proposal must extend challenge window");
    await waitUntil(state.challengeClosesAt.toNumber());
    for (const judge of f.judges.slice(3, 5)) {
      await program.methods.appealVote(2).accounts({market: f.market, judge: judge.publicKey}).signers([judge]).rpc();
    }
    await assert.rejects(() => program.methods.appealVote(2).accounts({market: f.market, judge: f.judges[3].publicKey}).signers([f.judges[3]]).rpc());
    state = await program.account.market.fetch(f.market);
    await waitUntil(state.appealClosesAt.toNumber());
    await program.methods.finalize().accounts({market: f.market}).rpc();
    assert.equal((await program.account.market.fetch(f.market)).result, 2);
    await program.methods.claim().accounts(claimAccounts(f)).rpc();
    assert.equal((await spl.getAccount(provider.connection, f.source)).amount, 1000n);
  });
});
