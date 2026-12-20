const assert = require('node:assert/strict');
const anchor = require('@coral-xyz/anchor');
const spl = require('@solana/spl-token');
const {Keypair, PublicKey} = require('@solana/web3.js');

describe('MARCO reserve exchange', function () {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.MarcoExchange;
  const payer = provider.wallet.payer;
  const supply = 1_000_000_000_000n;
  let mint, source, vault, state;
  const amount = n => new anchor.BN(n.toString());

  before(async function () {
    mint = await spl.createMint(provider.connection, payer, payer.publicKey, null, 6);
    source = await spl.createAccount(provider.connection, payer, mint, payer.publicKey);
    await spl.mintTo(provider.connection, payer, mint, source, payer, supply);
    await spl.setAuthority(provider.connection, payer, mint, payer, spl.AuthorityType.MintTokens, null);
    [state] = PublicKey.findProgramAddressSync([Buffer.from('exchange'), mint.toBuffer()], program.programId);
    [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), mint.toBuffer()], program.programId);
    await program.methods.initialize().accounts({initializer: payer.publicKey, mint, source, state, vault, tokenProgram: spl.TOKEN_PROGRAM_ID}).rpc();
  });

  it('backs issued units with SOL and redeems at the same rate', async function () {
    const tokens = await spl.createAccount(provider.connection, payer, mint, payer.publicKey, Keypair.generate());
    const before = await provider.connection.getBalance(state);
    const accounts = {user: payer.publicKey, mint, state, vault, userTokens: tokens, tokenProgram: spl.TOKEN_PROGRAM_ID};
    await program.methods.buy(amount(1000)).accounts(accounts).rpc();
    assert.equal((await spl.getAccount(provider.connection, tokens)).amount, 10000n);
    assert.equal(await provider.connection.getBalance(state), before + 1000);
    await program.methods.sell(amount(10000)).accounts(accounts).rpc();
    assert.equal((await spl.getAccount(provider.connection, tokens)).amount, 0n);
    assert.equal(await provider.connection.getBalance(state), before);
    assert.equal((await program.account.exchange.fetch(state)).outstanding.toString(), '0');
  });
});
