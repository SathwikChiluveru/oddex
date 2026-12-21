// This client requires an Anchor Program constructed from a verified IDL and a
// connected wallet. The expected mint and program must come from trusted config.
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
const PLACEHOLDER = '11111111111111111111111111111111';

export function createMarketClient({ program, PublicKey, BN, expectedProgramId, expectedMint, tokenProgramId }) {
  if (!program || !PublicKey || !BN || !expectedProgramId || !expectedMint || !tokenProgramId) throw new Error('Market client is not configured');
  const programId = new PublicKey(expectedProgramId);
  const mint = new PublicKey(expectedMint);
  if (programId.toString() === PLACEHOLDER || mint.toString() === PLACEHOLDER) throw new Error('Placeholder addresses are not allowed');
  if (!program.programId.equals(programId)) throw new Error('Unexpected program');
  const wallet = program.provider.wallet.publicKey;
  if (!wallet) throw new Error('Wallet not connected');
  const pda = (label, ...keys) => PublicKey.findProgramAddressSync([new TextEncoder().encode(label), ...keys.map(key => key.toBuffer())], programId)[0];
  async function verify(marketAddress) {
    if (await program.provider.connection.getGenesisHash() !== DEVNET_GENESIS) throw new Error('Connect to Solana devnet');
    const marketKey = new PublicKey(marketAddress);
    const market = await program.account.market.fetch(marketKey);
    if (!market.mint.equals(mint)) throw new Error('Unexpected market mint');
    const vault = pda('vault', marketKey);
    if (!market.vault.equals(vault)) throw new Error('Unexpected market vault');
    return { market, marketKey, vault, vaultAuthority: pda('vault-authority', marketKey), position: pda('position', marketKey, wallet) };
  }
  return {
    fetch: verify,
    async placeBet(marketAddress, outcome, units, source) {
      if (![0, 1].includes(outcome) || typeof units !== 'bigint' || units <= 0n || units > 18446744073709551615n) throw new RangeError('Invalid stake');
      const {marketKey, vault, position} = await verify(marketAddress);
      return program.methods.placeBet(outcome, new BN(units.toString())).accounts({market: marketKey, position, bettor: wallet, source: new PublicKey(source), vault, tokenProgram: new PublicKey(tokenProgramId)}).rpc();
    },
    async claim(marketAddress, destination) {
      const {marketKey, vault, vaultAuthority, position} = await verify(marketAddress);
      return program.methods.claim().accounts({market: marketKey, position, owner: wallet, destination: new PublicKey(destination), vault, vaultAuthority, tokenProgram: new PublicKey(tokenProgramId)}).rpc();
    },
    async vote(marketAddress, choice, appeal = false) {
      if (![1, 2, 3].includes(choice)) throw new RangeError('Invalid vote');
      const {marketKey} = await verify(marketAddress);
      return (appeal ? program.methods.appealVote(choice) : program.methods.vote(choice)).accounts({market: marketKey, judge: wallet}).rpc();
    },
    async challenge(marketAddress) {
      const {marketKey, position} = await verify(marketAddress);
      return program.methods.challenge().accounts({market: marketKey, position, participant: wallet}).rpc();
    },
    async advance(marketAddress, action) {
      if (!['propose', 'finalize'].includes(action)) throw new RangeError('Invalid action');
      const {marketKey} = await verify(marketAddress);
      return program.methods[action]().accounts({market: marketKey}).rpc();
    }
  };
}
