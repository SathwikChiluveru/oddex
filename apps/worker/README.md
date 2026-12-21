# Settlement worker draft

This process polls an Anchor market program, re-fetches approved markets, and submits eligible `propose` or `finalize` instructions using a funded payer. It does not vote, challenge, claim, create destinations, or fund itself. Transactions can race with other workers or expire before confirmation. Errors are logged and retried on subsequent polls.

Install with `npm install` in this directory. Configure `SOLANA_RPC_URL`, `ODDEX_MARKET_IDL` (path to the generated Anchor IDL), `ODDEX_PROGRAM_ID`, `ODDEX_WORKER_KEYPAIR` (path to a Solana keypair JSON outside the repository) and `ODDEX_MARKET_MINT` (the trusted token mint). Start with `npm start`. Optional: `ODDEX_POLL_MS` (minimum 1000, default 15000), `ODDEX_MAX_ACTIONS` (transactions per poll, 1 to 500, default 25), and `ODDEX_MARKETS` (comma-separated list of at most 100 addresses; when set, discovery is replaced by that fixed list and `ODDEX_MARKET_MINT` is not needed).

**Automatic discovery.** Each poll asks the RPC node for markets owned by the program that match the trusted mint, are open, and are unresolved. The byte offsets for those filters are computed from the IDL, so they follow the account layout. The worker then skips any market whose mint or vault address does not match, skips markets with no stake at all, lets the planner decide whether a transition is due, re-fetches the market and submits `propose` or `finalize`. One-sided or deadlocked markets are still resolved, because the contract refunds them as invalid. Nobody needs to register a market with the worker. Fee spend per poll is bounded by `ODDEX_MAX_ACTIONS`; due markets beyond the cap wait for the next poll. Spam markets are not free for an attacker: each costs rent for the market and vault accounts and six judge acceptances, far more than the roughly 0.00001 SOL the worker spends settling one.

The worker checks that the IDL address matches the configured program ID. Use a dedicated low-balance payer and validate the program, mint, markets and network independently. Dependency overrides replace transitive TOML and RPC packages with newer major versions. The RPC transport has a local test, but the overrides require broader compatibility testing. Local-validator tests and a devnet run have exercised proposal and finalization. A separate worker process with no market list discovered and settled new devnet markets and cleaned up older unsettled ones. It has not been deployed to a host and is not ready for funds. RPC availability, chain time, fee funding and worker hosting remain operational dependencies.


## Running 24/7 (GitHub Actions)

`.github/workflows/worker.yml` runs the worker on devnet every 5 minutes. Each run polls for ~4.5 minutes
(`ODDEX_RUN_MS=270000`, `ODDEX_POLL_MS=30000`), so coverage is near-continuous. Overlapping runs are queued, not stacked.

- Secret `ODDEX_WORKER_KEYPAIR`: the worker wallet's JSON keypair (fees only, keep it lightly funded).
- Optional repo variable `SOLANA_RPC_URL`: a dedicated RPC endpoint; defaults to the public devnet RPC, which rate-limits.
- GitHub may delay or skip scheduled runs, and disables schedules after 60 days without repo activity.
  For hard guarantees, run `node index.mjs` (no `ODDEX_RUN_MS`) on an always-on host instead.
