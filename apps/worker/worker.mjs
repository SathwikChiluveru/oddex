import anchor from '@coral-xyz/anchor';
import web3 from '@solana/web3.js';
import { planSettlement } from '../../packages/settlement/plan.mjs';

const { PublicKey } = web3;
const { bs58 } = anchor.utils.bytes;
const SIZES = { bool: 1, u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, u64: 8, i64: 8, u128: 16, i128: 16, pubkey: 32 };
export const DEFAULT_MAX_ACTIONS = 25;

function sizeOf(idl, type) {
  if (typeof type === 'string') {
    if (!(type in SIZES)) throw new Error(`Unsupported IDL type ${type}`);
    return SIZES[type];
  }
  if (type.array) return sizeOf(idl, type.array[0]) * type.array[1];
  throw new Error('Unsupported IDL type');
}

// Byte offset of a field inside an account, including the 8-byte Anchor discriminator.
// Computed from the IDL so the filters cannot drift from the real account layout.
export function fieldOffset(idl, typeName, field) {
  // Anchor's Program converts IDL names to camelCase; accept either spelling.
  const same = (a, b) => a.replace(/_/g, '').toLowerCase() === b.replace(/_/g, '').toLowerCase();
  const definition = idl.types.find(type => same(type.name, typeName));
  if (!definition || definition.type.kind !== 'struct') throw new Error(`IDL struct ${typeName} not found`);
  let offset = 8;
  for (const candidate of definition.type.fields) {
    if (same(candidate.name, field)) return offset;
    offset += sizeOf(idl, candidate.type);
  }
  throw new Error(`Field ${field} not found in ${typeName}`);
}

// Server-side filters: only markets for the trusted mint that are open and unresolved.
export function discoveryFilters(idl, mint) {
  const at = (field, bytes) => ({ memcmp: { offset: fieldOffset(idl, 'Market', field), bytes: bs58.encode(bytes) } });
  return [at('mint', new PublicKey(mint).toBytes()), at('open', Uint8Array.of(1)), at('result', Uint8Array.of(0))];
}

const asState = market => ({
  ...market,
  votingClosesAt: BigInt(market.votingClosesAt.toString()),
  challengeClosesAt: BigInt(market.challengeClosesAt.toString()),
  appealClosesAt: BigInt(market.appealClosesAt.toString()),
});
const totalStake = market => BigInt(market.pools[0].toString()) + BigInt(market.pools[1].toString());

async function submit({ program, publicKey, now, log }) {
  // Re-fetch immediately before submitting: the program enforces every deadline,
  // so racing workers are safe, but stale state would waste fees.
  const action = planSettlement(asState(await program.account.market.fetch(publicKey)), now);
  if (!action) return false;
  const signature = await program.methods[action]().accounts({ market: publicKey }).rpc();
  log.info(`${action} ${publicKey.toString()} ${signature}`);
  return true;
}

// Finds every open, unresolved market for `mint` owned by `program` and submits due transitions.
// Fee spend is bounded: wrong-mint or wrong-vault accounts and markets with no stake are skipped,
// and at most `maxActions` transactions are sent per call.
export async function discoverAndProcess({ program, now, mint, maxActions = DEFAULT_MAX_ACTIONS, allowedMarkets, log = console }) {
  if (!mint) throw new Error('A trusted mint is required to discover markets');
  const expectedMint = new PublicKey(mint);
  const allow = allowedMarkets ? new Set(allowedMarkets.map(key => key.toString())) : null;
  const found = await program.account.market.all(discoveryFilters(program.idl, expectedMint));
  let sent = 0, due = 0;
  for (const { publicKey, account } of found) {
    if (allow && !allow.has(publicKey.toString())) continue;
    try {
      if (!account.mint.equals(expectedMint)) continue;
      const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), publicKey.toBuffer()], program.programId);
      if (!account.vault.equals(vault)) continue;
      if (totalStake(account) === 0n) continue;
      if (!planSettlement(asState(account), now)) continue;
      due++;
      if (sent >= maxActions) continue;
      if (await submit({ program, publicKey, now, log })) sent++;
    } catch (error) { log.error(`market ${publicKey.toString()} failed: ${error.message}`); }
  }
  if (due > sent) log.info(`${due - sent} due markets deferred to the next poll (limit ${maxActions} per poll)`);
  return { found: found.length, due, sent };
}

// Explicit-list mode, kept for operators who want to restrict the worker to approved markets.
export async function processMarkets({ program, now, allowedMarkets, mint, maxActions, log = console }) {
  if (!allowedMarkets) return discoverAndProcess({ program, now, mint, maxActions, log });
  for (const publicKey of [...allowedMarkets]) {
    try { await submit({ program, publicKey, now, log }); }
    catch (error) { log.error(`market ${publicKey.toString()} failed: ${error.message}`); }
  }
}
