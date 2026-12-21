import { planSettlement } from '../../packages/settlement/plan.mjs';

// Re-fetch each market immediately before submitting. The program enforces all
// deadlines and accounts, so concurrent workers may race safely and retry.
export async function processMarkets({ program, now, allowedMarkets, log = console }) {
  const markets = [...allowedMarkets];
  for (const publicKey of markets) {

    try {
      const market = await program.account.market.fetch(publicKey);
      const state = { ...market, votingClosesAt: BigInt(market.votingClosesAt.toString()), challengeClosesAt: BigInt(market.challengeClosesAt.toString()), appealClosesAt: BigInt(market.appealClosesAt.toString()) };
      const action = planSettlement(state, now);
      if (action) {
        const signature = await program.methods[action]().accounts({ market: publicKey }).rpc();
        log.info(`${action} ${publicKey.toString()} ${signature}`);
      }
    } catch (error) { log.error(`market ${publicKey.toString()} failed: ${error.message}`); }
  }
}


