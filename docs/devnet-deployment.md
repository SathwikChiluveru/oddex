# Devnet deployment record

Devnet only. These are test assets with no value. Never reuse these addresses or procedures on mainnet.

| Item | Address |
| --- | --- |
| Deployer / upgrade authority | `GzDPw266GrGVvK4PCPr1iADP1e1CYPcq8JtxrdcrAbXH` |
| `marco_exchange` program | `8pZ7xwH1oMdHsmLJPGzT1dduk5gFqBHfyZaTYunWbFFo` |
| MARCO test mint (6 decimals) | `3Lqtq7FyzWfnXXMrDkNMZi6GnizLre1D9HD2B61WfaeA` |
| Exchange state PDA | `2vN7LVVSSC3AWR1XpcJ3NrVxqagVNwMkMUBt8DvEKaPM` |
| Exchange vault PDA | `532LUoGF4aRun7MizAEmDryQzhefqGLh6ybvF1sQCgby` |
| `oddex_markets` program | `61hc65AGfwv9m1jgjXSRfqDS1hZTJgULfaeAXmnFaaot` |

Verified after deployment: the on-chain `marco_exchange` bytecode hash equals the local build, the mint supply is exactly 1,000,000 MARCO, and the mint and freeze authorities are both null.

The programs are still upgradeable by the deployer key. Before any mainnet use, the authority must be revoked or placed behind a multisig, and the contracts need an independent security review. Program and deployer keypairs are stored outside the repository and must never be committed.

Notes: the first initialization run stopped after creating and minting the mint because the script omitted the `systemProgram` and `rent` accounts. The initialization was completed against that mint, and the script is now fixed.

The oddex_markets bytecode hash on devnet also equals the local build. IDLs: pps/oddex/public/oddex-market-idl.json (served to the app) and docs/devnet-idl/marco_exchange.json. They were assembled from the Anchor idl-build output with module prefixes removed and the fixed system-program and rent addresses added, matching what Anchor's CLI normally emits.

End-to-end check on devnet (scripts/devnet-smoke.cjs): exchange buy and sell; a market with six judges and two bets; the settlement worker proposed and finalized it; the winner claimed the whole pool, the loser received nothing, and the escrow ended at zero. Rate: 1 SOL buys 10,000 MARCO.

Settlement worker: `apps/worker` discovers markets automatically (see its README). On devnet it ran as a separate process with a dedicated fee wallet and no market list. It settled a freshly created market after the judges voted, and also settled earlier markets that had been left unfinished. About nine transactions cost roughly 0.000045 SOL. It is not deployed to any host; it only ran on this computer during testing.
