// Determine which permissionless market transition can be submitted at `now`.
// This planner does not submit transactions or guarantee inclusion before a deadline.
export function planSettlement(market, now) {
  if (typeof now !== 'bigint') throw new TypeError('now must be a bigint');
  for (const key of ['votingClosesAt', 'challengeClosesAt', 'appealClosesAt']) {
    if (typeof market[key] !== 'bigint') throw new TypeError(`${key} must be a bigint`);
  }
  if (!market.open || market.result !== 0) return null;
  if (market.proposed === 0) {
    if (now >= market.challengeClosesAt) return 'finalize';
    if (now >= market.votingClosesAt) return 'propose';
    return null;
  }
  if (market.challenged) return now >= market.appealClosesAt ? 'finalize' : null;
  return now >= market.challengeClosesAt ? 'finalize' : null;
}
