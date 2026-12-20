// Amounts are expressed in lamports and MARCO's smallest units.
export const LAMPORTS_PER_SOL = 1_000_000_000n;
export const MARCO_UNITS_PER_SOL = 10_000_000_000n;

function amount(value) {
  if (typeof value !== 'bigint' || value < 0n) throw new RangeError('Expected a non-negative bigint');
  return value;
}

export function buyMarco(lamports) {
  return amount(lamports) * 10n;
}

export function redeemMarco(units) {
  amount(units);
  if (units % 10n !== 0n) throw new RangeError('Redemption must be a multiple of 10 MARCO units');
  return units / 10n;
}

export function reserveSufficient(lamports, outstandingUnits) {
  return amount(lamports) * 10n >= amount(outstandingUnits);
}

// Each claim rounds down independently. Residual units remain in escrow and
// require an explicitly specified distribution or recovery policy.
export function payout(stake, winningPool, totalPool) {
  amount(stake); amount(winningPool); amount(totalPool);
  if (winningPool === 0n || winningPool > totalPool || stake > winningPool) throw new RangeError('Invalid pool');
  return stake * totalPool / winningPool;
}

export function shouldRefund(pools, winningIndex) {
  if (!Array.isArray(pools) || pools.length < 2 || !Number.isInteger(winningIndex) || winningIndex < 0 || winningIndex >= pools.length) throw new RangeError('Invalid outcomes');
  pools.forEach(amount);
  return pools.filter(pool => pool > 0n).length < 2 || pools[winningIndex] === 0n;
}

// Allocate every smallest unit using cumulative shares in a fixed, canonical
// position order. Each winner receives floor(end*T/W)-floor(start*T/W).
// Callers must agree on and persist the order before claims become available.
export function allocatePayouts(stakes, totalPool) {
  if (!Array.isArray(stakes) || stakes.length === 0) throw new RangeError('Expected winning positions');
  amount(totalPool);
  stakes.forEach(amount);
  const winningPool = stakes.reduce((sum, stake) => sum + stake, 0n);
  if (winningPool === 0n || winningPool > totalPool) throw new RangeError('Invalid pool');
  let prefix = 0n;
  return stakes.map(stake => {
    const before = prefix * totalPool / winningPool;
    prefix += stake;
    return prefix * totalPool / winningPool - before;
  });
}
