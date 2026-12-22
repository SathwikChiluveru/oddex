# Devnet deployment record

Devnet only. These are test assets with no value. Never reuse these addresses or procedures on mainnet.

| Item | Address |
| --- | --- |
| Deployer / upgrade authority | `GzDPw266GrGVvK4PCPr1iADP1e1CYPcq8JtxrdcrAbXH` |
| `marco_exchange` program | `8pZ7xwH1oMdHsmLJPGzT1dduk5gFqBHfyZaTYunWbFFo` |
| MARCO test mint (6 decimals) | `F9CTnb29Suq2U3rZspZX3NiMHgxYJHUpyMASszqTyaWn` |
| Exchange state PDA | `2vN7LVVSSC3AWR1XpcJ3NrVxqagVNwMkMUBt8DvEKaPM` |
| Exchange vault PDA | `532LUoGF4aRun7MizAEmDryQzhefqGLh6ybvF1sQCgby` |
| `oddex_markets` program | `61hc65AGfwv9m1jgjXSRfqDS1hZTJgULfaeAXmnFaaot` |

MARCO v2 mint (current): `F9CTnb29Suq2U3rZspZX3NiMHgxYJHUpyMASszqTyaWn`, created by `scripts/create-marco-v2-mint.cjs`. It has on-chain Metaplex metadata (name and symbol MARCO, URI `https://marcocoin.vercel.app/marco-token.json`), so wallets show MARCO instead of "Unknown Token". The mint authority and freeze authority are both null. The v2 exchange state PDA is `QZ1ogqpPUVSHARkmTw95gyM45oWVjdJfLLTkCddCPvY` and its vault PDA is `5ogUwo1oQaCgywaFCk2tAvZnHTXK6PZ4mAbtKzo51eV1`. The exchange state and vault PDAs in the table above belong to the original mint `3Lqtq7FyzWfnXXMrDkNMZi6GnizLre1D9HD2B61WfaeA`. The original mint is legacy: its balances do not migrate, and it has no metadata because its mint authority was revoked before metadata was created.

Verified after deployment: the on-chain `marco_exchange` bytecode hash equals the local build, the mint supply is exactly 1,000,000 MARCO, and the mint and freeze authorities are both null.

The programs are still upgradeable by the deployer key. Before any mainnet use, the authority must be revoked or placed behind a multisig, and the contracts need an independent security review. Program and deployer keypairs are stored outside the repository and must never be committed.

Notes: the first initialization run stopped after creating and minting the mint because the script omitted the `systemProgram` and `rent` accounts. The initialization was completed against that mint, and the script is now fixed.

The oddex_markets bytecode hash on devnet also equals the local build. IDLs: pps/oddex/public/oddex-market-idl.json (served to the app) and docs/devnet-idl/marco_exchange.json. They were assembled from the Anchor idl-build output with module prefixes removed and the fixed system-program and rent addresses added, matching what Anchor's CLI normally emits.

End-to-end check on devnet (scripts/devnet-smoke.cjs): exchange buy and sell; a market with six judges and two bets; the settlement worker proposed and finalized it; the winner claimed the whole pool, the loser received nothing, and the escrow ended at zero. Rate: 1 SOL buys 10,000 MARCO.

Settlement worker: `apps/worker` discovers markets automatically (see its README). On devnet it ran as a separate process with a dedicated fee wallet and no market list. It settled a freshly created market after the judges voted, and also settled earlier markets that had been left unfinished. About nine transactions cost roughly 0.000045 SOL. It is not deployed to any host; it only ran on this computer during testing.
