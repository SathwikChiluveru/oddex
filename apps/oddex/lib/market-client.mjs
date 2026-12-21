// This client requires an Anchor Program constructed from a verified IDL and a
// connected wallet. The expected mint and program must come from trusted config.
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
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
    async createDraft({marketKeypair, questionHash, judges, appealJudges, bettingClosesAt, votingOpensAt, votingClosesAt, challengeClosesAt, appealClosesAt, maxStake}) {
      if (await program.provider.connection.getGenesisHash() !== DEVNET_GENESIS) throw new Error('Connect to Solana devnet');
      if (!marketKeypair?.publicKey || !marketKeypair?.secretKey) throw new Error('Market keypair required');
      if (!Array.isArray(questionHash) && !(questionHash instanceof Uint8Array)) throw new Error('Expected 32-byte question hash');
      if (questionHash.length !== 32 || !Array.from(questionHash).every(x => Number.isInteger(x) && x >= 0 && x <= 255)) throw new Error('Expected 32-byte question hash');
      if (!Array.isArray(judges) || judges.length !== 3 || !Array.isArray(appealJudges) || appealJudges.length !== 3) throw new Error('Six judges required');
      const initial = judges.map(x => new PublicKey(x)), appeal = appealJudges.map(x => new PublicKey(x));
      const keys = [...initial, ...appeal].map(x => x.toString());
      if (new Set(keys).size !== 6 || keys.includes(PLACEHOLDER)) throw new Error('Judges must be distinct and valid');
      const deadlines = [bettingClosesAt, votingOpensAt, votingClosesAt, challengeClosesAt, appealClosesAt];
      if (deadlines.some(x => !Number.isSafeInteger(x) || x < 0) || deadlines[1] < deadlines[0] || deadlines.slice(2).some((x, i) => x <= deadlines[i + 1])) throw new RangeError('Invalid deadlines');
      if (typeof maxStake !== 'bigint' || maxStake <= 0n || maxStake > 18446744073709551615n) throw new RangeError('Invalid stake limit');
      const market = marketKeypair.publicKey;
      const vault = pda('vault', market), vaultAuthority = pda('vault-authority', market);
      const signature = await program.methods.createDraft(Array.from(questionHash), initial, appeal, ...deadlines.map(x => new BN(String(x))), new BN(maxStake.toString())).accounts({market, creator: wallet, mint, vault, vaultAuthority, tokenProgram: new PublicKey(tokenProgramId)}).signers([marketKeypair]).rpc();
      return {market, signature};
    },
    async acceptJudge(marketAddress, appeal = false) {
      const {marketKey} = await verify(marketAddress);
      return (appeal ? program.methods.acceptAppealJudge() : program.methods.acceptJudge()).accounts({market: marketKey, judge: wallet}).rpc();
    },
    async openMarket(marketAddress) {
      const {marketKey} = await verify(marketAddress);
      return program.methods.openMarket().accounts({market: marketKey, creator: wallet}).rpc();
    },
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
