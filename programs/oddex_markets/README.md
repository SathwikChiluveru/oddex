# Oddex market program specification

This directory contains an unverified Anchor prototype with token escrow, betting, judge votes, timeout refunds, and claims. The program ID is a placeholder. The program compiles and the local-validator suite passed on Linux at commit 32d4549. This limited test coverage does not establish safety or readiness for deployment. The appeal implementation requires further testing and requires six independent wallets to accept before opening. Group membership enforcement, official MARCO mint pinning, and account cleanup are not implemented. The draft rejects mints with active mint or freeze authorities, but a creator can select any otherwise eligible mint. The last winning position to claim receives the integer rounding remainder, so its payout can depend on claim order. Remainder stays in the vault until all winning positions claim. Do not deploy or send funds to it.

## State and escrow

Each market needs immutable creator, token mint, question digest, close, voting-open, and voting-close timestamps, three accepted judge public keys, and an isolated program-controlled token vault. Store each participant's stake separately by outcome, and maintain checked integer totals. Enforce a maximum stake across both outcomes per participant. Token transfers and state updates must be atomic. Validate every token account's mint and owner and derive vault authority and position addresses from canonical seeds.

## Lifecycle

A draft opens only after all three initial judges and three distinct appeal judges accept. Bets require an open market, current chain time strictly before close, a positive amount and a participant who is not a judge. Terms and judges are immutable once opened. After close, judges each cast one immutable YES, NO or INVALID vote. Two identical votes yield a proposed outcome. If voting times out without a majority, the market is refundable. A preselected appeal panel votes if a participant challenges the proposed result during the fixed challenge window. If no proposal is submitted in that window, finalization refunds the market.

Finalization is permissionless after the applicable deadline. INVALID, no consensus, an empty winning side, or a one-sided market makes every position refundable. Otherwise winners claim a proportional share using checked wide integer arithmetic. The last winning position receives the remaining units. Claims are permissionless only when the destination is constrained to the position owner; each position must be marked claimed atomically. Refunds return both stakes. Losers cannot claim a payout.

## Open decisions

Assess whether giving the rounding remainder to the final winner is acceptable. Review appeal deadlines, panel acceptance, conflicts of interest, timestamp boundaries, account rent recovery, destination creation costs, and incentives for permissionless transactions. On-chain wallet identities cannot prevent judge collusion or one person controlling multiple wallets. Deadlines do not execute transactions by themselves.

## Required verification

Test unauthorized signer and account substitution attempts, wrong mint and vault accounts, arithmetic limits, deadlines at exact boundaries, double voting and claiming, each timeout, ties, invalid outcomes, failed transfers, concurrent bets, and conservation of all escrowed units. Run Anchor integration tests on a local validator and obtain independent security review before using real funds.


