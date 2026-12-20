# Economic model

The proposed exchange releases 10,000 MARCO per SOL, with six MARCO decimals. One lamport therefore buys ten smallest MARCO units. Redemption requires a multiple of ten smallest units. This model assumes every issued token enters circulation through the exchange and all reserve funds remain available. Token authority revocation alone cannot ensure that an upgradeable exchange preserves these guarantees.

In a pari-mutuel market, a winning stake receives its proportion of the total pool. This library rounds each claim down, so residual units remain in escrow. A production contract must define and test a deterministic residual policy. A single-sided market, an invalid market, or an outcome with no winning stakes refunds the original stakes. Displayed odds change as stakes arrive.

Judges supply real-world outcomes. They can be absent, mistaken or collude. Timeouts can make refunds eligible, but a transaction is still needed to execute them. Wallet identities alone cannot prove independence. A production design must specify eligibility, appeals, deadlines, costs, and permissionless claim execution before funds are at risk. These calculations are prototypes and are not deployed contracts.

A tested candidate for exact allocation is available in `allocatePayouts`. It uses cumulative proportional shares in a fixed position order, allocating all escrowed units. A contract would need to commit to that order and store each position's prefix so claims can occur in any order. This is a mathematical prototype, not a deployed settlement rule.
