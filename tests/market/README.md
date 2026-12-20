# Market validator integration draft

This suite requires a local validator and a freshly generated program keypair. Replace the placeholder market program ID in `programs/oddex_markets/src/lib.rs` and configure the same ID in `Anchor.toml` for localnet before compiling or running. Never use this draft with funds. Install dependencies in this directory and run this suite through `anchor test` or against a local validator with `ANCHOR_PROVIDER_URL` and `ANCHOR_WALLET` configured and the program deployed. It has not yet been run.

The suite uses validator block time and checks acceptance, early votes, caps, escrow, finalization and beneficiary-bound claims. Appeal, timeout refunds, simultaneous transactions, wrong vault/mint and boundary tests remain necessary. The short deadlines are for a local validator only.

Appeal majority and no-proposal timeout refund scenarios are included, as is a wrong-vault check. These are still unexecuted and need local-validator verification. In particular, the time windows are short and may need adjustment for slower local test hosts.

Creation-constraint cases reject duplicate/default judges, unsafe mint authorities, and elapsed deadlines. One test records the current known gap that an unrelated fixed mint is accepted. Update that expectation once official-mint pinning is implemented. The appeal case also checks that a delayed proposal extends its challenge window.
