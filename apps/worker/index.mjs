import fs from 'node:fs';
import anchor from '@coral-xyz/anchor';
import web3 from '@solana/web3.js';
import { processMarkets } from './worker.mjs';
const { AnchorProvider, Program, Wallet } = anchor;
const { Connection, Keypair, PublicKey } = web3;
const { SOLANA_RPC_URL, ODDEX_MARKET_IDL, ODDEX_PROGRAM_ID, ODDEX_WORKER_KEYPAIR } = process.env;
if (!SOLANA_RPC_URL || !ODDEX_MARKET_IDL || !ODDEX_PROGRAM_ID || !ODDEX_WORKER_KEYPAIR) throw new Error('Set SOLANA_RPC_URL, ODDEX_MARKET_IDL, ODDEX_PROGRAM_ID, and ODDEX_WORKER_KEYPAIR');
const idl = JSON.parse(fs.readFileSync(ODDEX_MARKET_IDL, 'utf8'));
if (idl.address !== new PublicKey(ODDEX_PROGRAM_ID).toBase58()) throw new Error('IDL address does not match configured program');
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(ODDEX_WORKER_KEYPAIR, 'utf8'))));
const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
const provider = new AnchorProvider(connection, new Wallet(payer), { commitment: 'confirmed' });
const program = new Program(idl, provider);
const { ODDEX_MARKET_MINT } = process.env;
const marketStrings = [...new Set((process.env.ODDEX_MARKETS || '').split(',').map(x => x.trim()).filter(Boolean))];
if (marketStrings.length > 100) throw new Error('At most 100 markets per worker');
// Without ODDEX_MARKETS the worker discovers every open market for the trusted mint.
// With it, the worker is restricted to that approved list.
const allowedMarkets = marketStrings.length ? marketStrings.map(x => new PublicKey(x)) : undefined;
if (!allowedMarkets && !ODDEX_MARKET_MINT) throw new Error('Set ODDEX_MARKET_MINT (trusted token mint) for automatic discovery, or ODDEX_MARKETS for an explicit list');
const mint = ODDEX_MARKET_MINT ? new PublicKey(ODDEX_MARKET_MINT) : undefined;
const maxActions = Number(process.env.ODDEX_MAX_ACTIONS || 25);
if (!Number.isSafeInteger(maxActions) || maxActions < 1 || maxActions > 500) throw new Error('ODDEX_MAX_ACTIONS must be between 1 and 500');
const delay = Number(process.env.ODDEX_POLL_MS || 15000);
if (!Number.isSafeInteger(delay) || delay < 1000) throw new Error('ODDEX_POLL_MS must be at least 1000');
// Optional run window (ms). When set, the worker stops starting new polls after it elapses,
// so a scheduled job (e.g. GitHub Actions cron) can run it in bounded slices.
const runMs = process.env.ODDEX_RUN_MS ? Number(process.env.ODDEX_RUN_MS) : undefined;
if (runMs !== undefined && (!Number.isSafeInteger(runMs) || runMs < 1000)) throw new Error('ODDEX_RUN_MS must be at least 1000');
const deadline = runMs === undefined ? Infinity : Date.now() + runMs;
while (Date.now() < deadline) {
  try {
    const slot = await connection.getSlot('confirmed');
    const timestamp = await connection.getBlockTime(slot);
    if (timestamp === null) throw new Error('Chain clock unavailable');
    await processMarkets({ program, now: BigInt(timestamp), allowedMarkets, mint, maxActions });
  } catch (error) { console.error(`poll failed: ${error.message}`); }
  await new Promise(resolve => setTimeout(resolve, delay));
}



