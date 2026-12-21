# Settlement planner

`plan.mjs` selects `propose`, `finalize`, or no action for the current draft market state and a chain timestamp. It is an isolated prototype and does not fetch accounts, submit transactions, fund fees, or handle retries. Before using it, validate the official program ID and account data, read the on-chain clock, re-fetch state before submission, and handle races and transaction failures. On-chain constraints remain authoritative.

Run `node --test packages/settlement/plan.test.mjs`.
