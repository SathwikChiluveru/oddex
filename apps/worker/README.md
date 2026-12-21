# Settlement worker draft

This process polls an Anchor market program, re-fetches approved markets, and submits eligible `propose` or `finalize` instructions using a funded payer. It does not vote, challenge, claim, create destinations, or fund itself. Transactions can race with other workers or expire before confirmation. Errors are logged and retried on subsequent polls.

Install with `npm install` in this directory. Configure `SOLANA_RPC_URL`, `ODDEX_MARKET_IDL` (path to generated Anchor IDL), `ODDEX_PROGRAM_ID`, `ODDEX_WORKER_KEYPAIR` (path to a Solana keypair JSON outside the repository), and `ODDEX_MARKETS` (comma-separated approved market addresses). Optionally set `ODDEX_POLL_MS`, minimum 1000. Start with `npm start`.

The worker checks that the IDL address matches the configured program ID and processes only approved markets to limit unsolicited fee expenditure. It reads all program market accounts before filtering, which may not scale. Use a dedicated low-balance payer and validate the program, mint, markets and network independently. This implementation has mocked unit coverage only. It has not been tested against a validator or deployed and is not ready for funds. RPC availability, chain time, fee funding and worker hosting remain operational dependencies.
