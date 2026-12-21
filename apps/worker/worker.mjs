import { planSettlement } from '../../packages/settlement/plan.mjs';

// Re-fetch each market immediately before submitting. The program enforces all
// deadlines and accounts, so concurrent workers may race safely and retry.
export async function processMarkets({ program, now, allowedMarkets, log = console }) {
  const markets = await program.account.market.all();
  for (const entry of markets) {
    if (!allowedMarkets.has(entry.publicKey.toString())) continue;
    try {
      const market = await program.account.market.fetch(entry.publicKey);
      const state = { ...market, votingClosesAt: BigInt(market.votingClosesAt.toString()), challengeClosesAt: BigInt(market.challengeClosesAt.toString()), appealClosesAt: BigInt(market.appealClosesAt.toString()) };
      const action = planSettlement(state, now);
      if (action) {
        const signature = await program.methods[action]().accounts({ market: entry.publicKey }).rpc();
        log.info(`${action} ${entry.publicKey.toString()} ${signature}`);
      }
    } catch (error) { log.error(`market ${entry.publicKey.toString()} failed: ${error.message}`); }
  }
}

