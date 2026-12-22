'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { useWallet, CONFIG } from './Wallet';
import { phaseOf, hashHex, questionHashFor, mintOffset, positionAddress } from '../lib/chain.mjs';

const MarketsContext = createContext(null);
export const useMarkets = () => useContext(MarketsContext);

const POLL_MS = 20000;
const ORDER = { betting: 0, voting: 1, proposal: 2, challenge: 3, appeal: 4, finalize: 5, closed: 6, draft: 7, resolved: 8 };

export function MarketsProvider({ children }) {
  const { getReadProgram, supabase, session, address } = useWallet();
  const [raw, setRaw] = useState([]);
  const [positions, setPositions] = useState({});
  const [positionsFor, setPositionsFor] = useState(undefined); // wallet the loaded positions belong to
  const [metadata, setMetadata] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0); // chain clock minus local clock, seconds
  const [tick, setTick] = useState(0);
  const fails = useRef(0);
  const timer = useRef(null);
  const programRef = useRef(null);

  const load = useCallback(async () => {
    clearTimeout(timer.current);
    try {
      const program = programRef.current || (programRef.current = await getReadProgram());
      const anchor = await import('@coral-xyz/anchor');
      const idl = program.idl;
      const filter = { memcmp: { offset: mintOffset(idl), bytes: new PublicKey(CONFIG.mint).toBase58() } };
      const accounts = await program.account.market.all([filter]);
      const slot = await program.provider.connection.getSlot('confirmed');
      const chainTime = await program.provider.connection.getBlockTime(slot).catch(() => null);
      if (chainTime) setOffset(chainTime - Math.floor(Date.now() / 1000));
      setRaw(accounts.map(item => ({ address: item.publicKey.toString(), account: item.account })));
      if (address && accounts.length) {
        const keys = accounts.map(item => positionAddress(CONFIG.programId, item.publicKey, address));
        const found = await program.account.position.fetchMultiple(keys);
        const next = {};
        accounts.forEach((item, i) => { if (found[i]) next[item.publicKey.toString()] = found[i]; });
        setPositions(next);
      } else setPositions({});
      setPositionsFor(address || null);
      fails.current = 0; setError(''); void anchor;
    } catch (e) {
      fails.current += 1;
      setError(/429|too many/i.test(e?.message || '') ? 'The public devnet RPC is busy. Retrying shortly…' : (e?.message || 'Could not load markets.'));
    } finally {
      setLoading(false);
      timer.current = setTimeout(load, Math.min(120000, POLL_MS * 2 ** Math.min(fails.current, 3)));
    }
  }, [getReadProgram, address]);

  useEffect(() => { load(); return () => clearTimeout(timer.current); }, [load]);
  useEffect(() => { const id = setInterval(() => setTick(t => t + 1), 5000); return () => clearInterval(id); }, []);

  // Question text lives off-chain; match it to the on-chain hash for groups the user belongs to.
  const loadMetadata = useCallback(async () => {
    if (!supabase || !session) { setMetadata({}); return; }
    const { data } = await supabase.from('market_metadata').select('question,rules');
    if (!data) return;
    const map = {};
    for (const row of data) map[hashHex(questionHashFor(row.question, row.rules))] = row;
    setMetadata(map);
  }, [supabase, session]);
  useEffect(() => { loadMetadata().catch(() => {}); }, [loadMetadata]);
  // Callers reload after saving a description, so refresh the text too.
  const reload = useCallback(() => { loadMetadata().catch(() => {}); return load(); }, [loadMetadata, load]);

  const nowSec = useMemo(() => Math.floor(Date.now() / 1000) + offset, [offset, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const markets = useMemo(() => raw.map(({ address: key, account }) => {
    const text = metadata[hashHex(Uint8Array.from(account.questionHash))];
    return { address: key, account, phase: phaseOf(account, nowSec), question: text?.question ?? null, rules: text?.rules ?? null, position: positions[key] ?? null };
  }).sort((a, b) => ORDER[a.phase.key] - ORDER[b.phase.key] || Number(b.account.bettingClosesAt) - Number(a.account.bettingClosesAt)), [raw, metadata, positions, nowSec]);

  const positionsLoaded = positionsFor !== undefined && positionsFor === (address || null);
  const value = { markets, loading, positionsLoaded, error, reload, now: nowSec };
  return <MarketsContext.Provider value={value}>{children}</MarketsContext.Provider>;
}
