# MARCO and Oddex prototypes

Both sites are Next.js applications with simulated data. Phantom wallet connection is available, while token balances, exchanges and markets are simulated. No token, exchange program, market program, or settlement service has been deployed.

Install Node.js 20.9 or newer. In each application directory, run `npm install` followed by `npm run dev`. Run MARCO on port 3000 and Oddex on port 3001. The MARCO site links to Oddex at `http://localhost:3001` by default and supports `NEXT_PUBLIC_ODDEX_URL` for other deployments.

Run the economic checks from the repository root with `node --test packages/economics/index.test.mjs`. See `docs/economics.md` and `docs/launch-boundaries.md` for limitations and remaining design decisions.

## Current implementation status

Phantom wallet connection is available in both sites. The network is not verified or switched by the apps, and all balances, exchanges and bets remain simulated. No token or program has been deployed. The wallet integration has not been tested with a browser extension.

`programs/marco_exchange` contains an experimental Anchor program with a placeholder program ID. It has not been compiled or exercised against a validator. Do not deploy it or use it with funds. The market design is documented in `programs/oddex_markets`.


`apps/oddex/lib/market-client.mjs` is an experimental devnet Anchor adapter for fetching, betting, judging, challenging, finalizing and claiming. It requires a connected wallet, trusted IDL, verified program and mint addresses, and checks the devnet genesis hash and market vault before submitting transactions. It is not connected to the UI and has not been tested against a deployed program. The existing simulated interface does not use it. Run its isolated tests with `node --test apps/oddex/lib/market-client.test.mjs`.

The optional MARCO devnet exchange panel requires `NEXT_PUBLIC_MARCO_PROGRAM_ID` and `NEXT_PUBLIC_MARCO_MINT`, plus optional `NEXT_PUBLIC_SOLANA_RPC_URL`. It rejects non-devnet genesis and undeployed or placeholder program IDs. No address is configured by default. Wallet signatures send actual devnet transactions, so configure only independently verified test deployments. The older calculator remains simulated. The panel has not been tested against a deployed program or wallet extension.

The experimental Oddex devnet tools are hidden by default. To enable them, set `NEXT_PUBLIC_ODDEX_DEVNET_ENABLED=true`, `NEXT_PUBLIC_ODDEX_PROGRAM_ID`, and `NEXT_PUBLIC_MARCO_MINT`, and place the verified program IDL at `apps/oddex/public/oddex-market-idl.json`. The IDL address must match the configured program. Optionally set `NEXT_PUBLIC_SOLANA_RPC_URL` to a devnet RPC endpoint. The tools require a connected Phantom wallet and use token base units. The dashboard remains a simulation. No verified deployment or IDL is bundled, and this interface has not been tested with a wallet or validator. Dependency overrides upgrade transitive TOML and JSON-RPC packages beyond Anchor?s declared ranges. npm audit reports no known vulnerabilities, but these overrides need validator and browser testing before deployment.
