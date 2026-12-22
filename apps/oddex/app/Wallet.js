'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Connection, PublicKey } from '@solana/web3.js';
import { createClient } from '@supabase/supabase-js';
import { createMarketClient } from '../lib/market-client.mjs';
import { ataFor, TOKEN_PROGRAM_ID } from '../lib/chain.mjs';

export const CONFIG = {
  rpc: process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com',
  programId: process.env.NEXT_PUBLIC_ODDEX_PROGRAM_ID,
  mint: process.env.NEXT_PUBLIC_MARCO_MINT,
  marcoUrl: process.env.NEXT_PUBLIC_MARCO_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : ''),
};

const WalletContext = createContext(null);
export const useWallet = () => useContext(WalletContext);
let browserSupabase = null;

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || typeof window === 'undefined') return null;
  if (!browserSupabase) browserSupabase = createClient(url, key);
  return browserSupabase;
}

export function WalletProvider({ children }) {
  const [provider, setProvider] = useState(null);
  const [address, setAddress] = useState('');
  const [marco, setMarco] = useState(null);
  const [session, setSession] = useState(null);
  const [notice, setNotice] = useState('');
  const connection = useMemo(() => new Connection(CONFIG.rpc, 'confirmed'), []);
  const [supabase, setSupabase] = useState(null);
  useEffect(() => { setSupabase(getSupabase()); }, []);
  const idlRef = useRef(null);

  // Phantom injects itself after load; look for it for ~20 seconds.
  useEffect(() => {
    let timer, tries = 0, stopped = false;
    const find = () => {
      if (stopped) return;
      const found = window.phantom?.solana;
      if (found?.isPhantom) { setProvider(found); return; }
      if (tries++ < 40) timer = setTimeout(find, 500);
    };
    find();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);

  // A Supabase session belongs to the wallet that signed it: end it when the wallet changes or leaves.
  useEffect(() => {
    if (!provider) return;
    provider.connect({ onlyIfTrusted: true }).then(r => setAddress(r.publicKey.toString())).catch(() => {});
    const changed = key => { setAddress(key ? key.toString() : ''); supabase?.auth.signOut(); };
    const gone = () => { setAddress(''); supabase?.auth.signOut(); };
    provider.on('accountChanged', changed);
    provider.on('disconnect', gone);
    return () => { provider.removeListener('accountChanged', changed); provider.removeListener('disconnect', gone); };
  }, [provider, supabase]);

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    supabase.auth.getSession().then(({ data }) => { if (live) setSession(data.session); });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => { live = false; data.subscription.unsubscribe(); };
  }, [supabase]);

  const marcoAccount = useMemo(() => (address && CONFIG.mint ? ataFor(CONFIG.mint, address).toString() : ''), [address]);

  const refresh = useCallback(async () => {
    if (!marcoAccount) { setMarco(null); return; }
    try {
      const account = await connection.getTokenAccountBalance(new PublicKey(marcoAccount)).catch(() => null);
      setMarco(account?.value.uiAmountString ?? '0');
    } catch { /* public RPC rate limit: keep the old number */ }
  }, [marcoAccount, connection]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  const connect = useCallback(async () => {
    const found = provider || window.phantom?.solana;
    if (!found?.isPhantom) { setNotice('Phantom was not found. Install it from phantom.app, then reload.'); return; }
    try { setNotice(''); const result = await found.connect(); setProvider(found); setAddress(result.publicKey.toString()); }
    catch { setNotice('Wallet connection was cancelled.'); }
  }, [provider]);

  const disconnect = useCallback(async () => {
    try { await provider?.disconnect(); } finally { setAddress(''); supabase?.auth.signOut(); }
  }, [provider, supabase]);

  const signIn = useCallback(async () => {
    if (!supabase) { setNotice('Accounts are not configured for this deployment.'); return; }
    const found = provider || window.phantom?.solana;
    if (!found?.isPhantom) { setNotice('Phantom was not found. Install it from phantom.app, then reload.'); return; }
    try {
      setNotice('');
      if (!address) { const result = await found.connect(); setProvider(found); setAddress(result.publicKey.toString()); }
      const { error } = await supabase.auth.signInWithWeb3({ chain: 'solana', statement: 'Sign in to Oddex.', wallet: found });
      if (error) throw error;
    } catch { setNotice('Sign-in failed or was cancelled.'); }
  }, [provider, address, supabase]);

  const signOut = useCallback(async () => { await supabase?.auth.signOut(); }, [supabase]);

  const loadIdl = useCallback(async () => {
    if (idlRef.current) return idlRef.current;
    const response = await fetch('/oddex-market-idl.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Verified market IDL is missing.');
    const idl = await response.json();
    if (idl.address !== CONFIG.programId) throw new Error('IDL program address does not match configuration.');
    return (idlRef.current = idl);
  }, []);

  const getReadProgram = useCallback(async () => {
    if (!CONFIG.programId || !CONFIG.mint) throw new Error('Oddex is not configured for this deployment.');
    const [{ AnchorProvider, Program }, idl] = await Promise.all([import('@coral-xyz/anchor'), loadIdl()]);
    const refuse = async () => { throw new Error('Connect Phantom first.'); };
    const readOnly = { publicKey: new PublicKey('11111111111111111111111111111111'), signTransaction: refuse, signAllTransactions: refuse };
    return new Program(idl, new AnchorProvider(connection, readOnly, { commitment: 'confirmed' }));
  }, [connection, loadIdl]);

  const getClient = useCallback(async () => {
    const found = provider || window.phantom?.solana;
    if (!found?.isPhantom || !address) throw new Error('Connect Phantom first.');
    const [{ AnchorProvider, Program, BN }, idl] = await Promise.all([import('@coral-xyz/anchor'), loadIdl()]);
    const owner = new PublicKey(address);
    const wallet = {
      publicKey: owner,
      signTransaction: tx => found.signTransaction(tx),
      signAllTransactions: txs => Promise.all(txs.map(tx => found.signTransaction(tx))),
    };
    const program = new Program(idl, new AnchorProvider(connection, wallet, { commitment: 'confirmed' }));
    return createMarketClient({ program, PublicKey, BN, expectedProgramId: CONFIG.programId, expectedMint: CONFIG.mint, tokenProgramId: TOKEN_PROGRAM_ID.toString() });
  }, [provider, address, connection, loadIdl]);

  const value = { provider, address, connection, connect, disconnect, marco, refresh, session, supabase, signIn, signOut, getClient, getReadProgram, marcoAccount, notice, setNotice };
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}
