# Mainnet readiness checklist

Status as of 2026-12-22. **Verdict: NO-GO.** On-chain facts come from `docs/devnet-deployment.md` and were not re-checked against a live RPC.

## 1. Upgrade authority: TODO

- Evidence: the deployer key is the upgrade authority for both programs (`docs/devnet-deployment.md`). No `--final` or multisig step exists in the repo.
- Options:
  - `solana program set-upgrade-authority <PROGRAM_ID> --final`: immutable. No fixes after launch, so run it only after audit and validator tests pass.
  - Multisig (e.g. Squads): fixes stay possible through signer quorum. Trade-offs are signer custody, operating overhead, and a trust set to disclose.
  - Keep the deployer key: not acceptable for mainnet.
- Decide per program and rehearse on devnet.

## 2. Independent security audit: TODO

No audit exists. Scope:
- `marco_exchange`: initialize, vault authority, buy/sell arithmetic, rent guard.
- `oddex_markets`: escrow, deadlines, voting, appeal, finalize, claim payout, account constraints, signer seeds.
- `apps/worker`: key handling and transaction planning.

Include the open-decision lists in `programs/*/README.md` and `docs/launch-boundaries.md`.

## 3. Mint and freeze authority: TODO for mainnet (DONE on devnet)

- Evidence: `docs/devnet-deployment.md` records both authorities as null on the devnet mint. `marco_exchange::initialize` rejects mints that have an authority.
- TODO: create the mainnet mint with both null and verify on-chain before initialization.

## 4. Supply and reserve invariants: TODO (tests)

Enforced in code: supply must equal 1,000,000,000,000 base units with the full supply in the source account; `buy` rejects trades that push `outstanding` above SUPPLY; `sell` decrements it; 10 base units per lamport, sells in multiples of 10.

Known gaps (`programs/marco_exchange/README.md`):
- Direct vault transfers do not change `outstanding`.
- Burns do not reduce `outstanding`, so reserves can exceed liabilities.
- Under 10 base units cannot be redeemed alone; no recovery path exists.

Tests to add: vault plus circulating balances equal SUPPLY (absent burns), reserve rent, overflow, concurrent trades, initialization replay. The only unit test is `conversion_exact`.

## 5. Judge and oracle trust model: TODO (decision)

- Three creator-chosen judges vote, with a three-judge appeal panel. Judges cannot bet.
- Votes are plaintext on-chain with no commit-reveal, so later judges see earlier votes (blind-vote risk). The UI lets judges vote without seeing the question once they tick a box (`apps/oddex/app/tabs/JudgePanel.js`).
- Question text is off-chain; only its hash is on-chain. Markets without text are shown as "archived" (`apps/oddex/app/Discover.js`). If that metadata is lost, the question cannot be verified.
- Not prevented: judge collusion, one person with many wallets, group enforcement (`programs/oddex_markets/README.md`).

## 6. Worker key custody and fee wallet: TODO (partly done)

- DONE: the worker can only submit `propose` and `finalize` (`apps/worker/worker.mjs`). The key is read from outside the repo, and the workflow stores it in a secret under `umask 077`.
- TODO: `rm -f` runs only on success; use `if: always()`.
- TODO: dedicated low-balance mainnet payer, top-up limit, key rotation, balance monitoring.
- Conflict: `docs/devnet-deployment.md` says the worker is "not deployed to any host", but `.github/workflows/worker.yml` runs it every 5 minutes. Confirm which is true.

## 7. Dedicated RPC provider: TODO

Workflow and apps default to the public devnet RPC, which rate-limits (`apps/worker/README.md`). Choose a dedicated mainnet provider, set `SOLANA_RPC_URL` and `NEXT_PUBLIC_SOLANA_RPC_URL`, and replace the devnet genesis check in `apps/marco/app/Exchange.js`.

## 8. Monitoring and incident plan: TODO

- No alerting code exists; the worker logs to the console only.
- Neither program has a pause or admin instruction (both `lib.rs` files). The upgrade authority is the only incident lever.
- Needed: alerts for failed polls, low payer balance, upgrade-authority changes, and unsettled markets past deadline; a runbook with named owners.

## 9. Go/no-go

- [ ] TODO: Program IDs reconciled. `marco_exchange` `declare_id` and `Anchor.toml` use `Fg6PaF...`; the devnet record lists `8pZ7xw...`. `oddex_markets` still has a placeholder ID.
- [ ] TODO: `marco_exchange/README.md` says "not compiled or tested", conflicting with the devnet record.
- [ ] TODO: upgrade authority set (item 1).
- [ ] TODO: audit complete, findings fixed (item 2).
- [x] DONE (devnet) / TODO (mainnet): mint and freeze authorities (item 3).
- [ ] TODO: invariant and validator tests passing (item 4).
- [ ] TODO: judge model accepted (item 5), worker payer (item 6), RPC (item 7), monitoring and runbook (item 8).
- [ ] TODO: jurisdiction-specific legal advice (`docs/launch-boundaries.md`).
