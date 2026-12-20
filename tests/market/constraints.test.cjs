const assert = require('node:assert/strict');
const anchor = require('@coral-xyz/anchor');
const spl = require('@solana/spl-token');
const {Keypair, PublicKey} = require('@solana/web3.js');

describe('Oddex market creation constraints', function () {
  this.timeout(120000);
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.OddexMarkets;
  const payer = provider.wallet.payer;
  const judges = Array.from({length: 6}, () => Keypair.generate().publicKey);
  const bn = n => new anchor.BN(n.toString());
  let safeMint;
  before(async function () {
    safeMint = await spl.createMint(provider.connection, payer, payer.publicKey, null, 6);
    await spl.setAuthority(provider.connection, payer, safeMint, payer, spl.AuthorityType.MintTokens, null);
  });
  async function create(mint, initial, appeal, deadlineOffset = 30) {
    const market = Keypair.generate();
    const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), market.publicKey.toBuffer()], program.programId);
    const [vaultAuthority] = PublicKey.findProgramAddressSync([Buffer.from('vault-authority'), market.publicKey.toBuffer()], program.programId);
    const slot = await provider.connection.getSlot('confirmed');
    const now = await provider.connection.getBlockTime(slot);
    const close = now + deadlineOffset;
    return program.methods.createDraft(Array(32).fill(9), initial, appeal, bn(close), bn(close + 1), bn(close + 2), bn(close + 3), bn(close + 4), bn(100))
      .accounts({market: market.publicKey, creator: payer.publicKey, mint, vault, vaultAuthority, tokenProgram: spl.TOKEN_PROGRAM_ID})
      .signers([market]).rpc();
  }
  it('rejects duplicate judges and default pubkeys across both panels', async function () {
    await assert.rejects(() => create(safeMint, [judges[0], judges[0], judges[1]], judges.slice(3)));
    await assert.rejects(() => create(safeMint, judges.slice(0,3), [judges[2], judges[4], judges[5]]));
    await assert.rejects(() => create(safeMint, [PublicKey.default, judges[1], judges[2]], judges.slice(3)));
    await assert.rejects(() => create(safeMint, judges.slice(0,3), [judges[3], judges[3], judges[5]]));
  });
  it('rejects mints with active mint or freeze authority', async function () {
    const mintable = await spl.createMint(provider.connection, payer, payer.publicKey, null, 6);
    const frozen = await spl.createMint(provider.connection, payer, payer.publicKey, payer.publicKey, 6);
    await spl.setAuthority(provider.connection, payer, frozen, payer, spl.AuthorityType.MintTokens, null);
    await assert.rejects(() => create(mintable, judges.slice(0,3), judges.slice(3)));
    await assert.rejects(() => create(frozen, judges.slice(0,3), judges.slice(3)));
  });
  it('rejects a betting deadline already passed', async function () {
    await assert.rejects(() => create(safeMint, judges.slice(0,3), judges.slice(3), -10));
  });
  it('currently accepts an unrelated fixed, non-freezable mint', async function () {
    // This test records a known limitation, not authorization to use arbitrary mints.
    const unrelated = await spl.createMint(provider.connection, payer, payer.publicKey, null, 6);
    await spl.setAuthority(provider.connection, payer, unrelated, payer, spl.AuthorityType.MintTokens, null);
    await create(unrelated, judges.slice(0,3), judges.slice(3));
  });
});
