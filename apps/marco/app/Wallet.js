'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Connection, PublicKey } from '@solana/web3.js';
import { associatedAddress } from '../lib/exchange.mjs';

const WalletContext = createContext(null);
export const useWallet = () => useContext(WalletContext);

export const RPC = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com';
export const PROGRAM_ID = process.env.NEXT_PUBLIC_MARCO_PROGRAM_ID;
export const MINT = process.env.NEXT_PUBLIC_MARCO_MINT;
export const ODDEX_URL = process.env.NEXT_PUBLIC_ODDEX_URL || 'http://localhost:3001';

// Phantom injects itself after the page loads, so look for it for a few seconds.
export function WalletProvider({ children }) {
  const [provider, setProvider] = useState(null);
  const [address, setAddress] = useState('');
  const [sol, setSol] = useState(null);
  const [marco, setMarco] = useState(null);
  const [notice, setNotice] = useState('');
  const connection = useMemo(() => new Connection(RPC, 'confirmed'), []);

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

  useEffect(() => {
    if (!provider) return;
    provider.connect({ onlyIfTrusted: true }).then(r => setAddress(r.publicKey.toString())).catch(() => {});
    const changed = key => setAddress(key ? key.toString() : '');
    const gone = () => setAddress('');
    provider.on('accountChanged', changed);
    provider.on('disconnect', gone);
    return () => { provider.removeListener('accountChanged', changed); provider.removeListener('disconnect', gone); };
  }, [provider]);

  const refresh = useCallback(async () => {
    if (!address) { setSol(null); setMarco(null); return; }
    try {
      const owner = new PublicKey(address);
      setSol((await connection.getBalance(owner)) / 1e9);
      if (MINT) {
        const account = await connection.getTokenAccountBalance(associatedAddress(new PublicKey(MINT), owner)).catch(() => null);
        setMarco(account?.value.uiAmountString ?? '0');
      }
    } catch { /* the public RPC rate-limits; keep the previous numbers */ }
  }, [address, connection]);

  useEffect(() => { refresh(); }, [refresh]);

  const connect = useCallback(async () => {
    const found = provider || window.phantom?.solana;
    if (!found?.isPhantom) { setNotice('Phantom was not found. Install it from phantom.app, then reload.'); return; }
    try { setNotice(''); const r = await found.connect(); setProvider(found); setAddress(r.publicKey.toString()); }
    catch { setNotice('Connection was cancelled.'); }
  }, [provider]);

  const disconnect = useCallback(async () => { try { await provider?.disconnect(); } finally { setAddress(''); } }, [provider]);

  const value = { provider, address, sol, marco, notice, connection, connect, disconnect, refresh };
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}
