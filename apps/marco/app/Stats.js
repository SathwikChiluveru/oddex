'use client';
import { useEffect, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { useWallet, PROGRAM_ID, MINT } from './Wallet';

const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d });
const EXPLORER = (kind, key) => `https://explorer.solana.com/${kind}/${key}?cluster=devnet`;

export default function Stats() {
  const { connection } = useWallet();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const addresses = (() => {
    if (!PROGRAM_ID || !MINT) return null;
    const program = new PublicKey(PROGRAM_ID), mint = new PublicKey(MINT);
    const [state] = PublicKey.findProgramAddressSync([Buffer.from('exchange'), mint.toBuffer()], program);
    const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), mint.toBuffer()], program);
    return { program, mint, state, vault };
  })();

  useEffect(() => {
    if (!addresses) return;
    let live = true;
    async function load() {
      try {
        const [supply, vault, state, rent] = await Promise.all([
          connection.getTokenSupply(addresses.mint), connection.getTokenAccountBalance(addresses.vault),
          connection.getAccountInfo(addresses.state), connection.getMinimumBalanceForRentExemption(49),
        ]);
        if (!live || !state) return;
        setData({ supply: Number(supply.value.uiAmountString), inVault: Number(vault.value.uiAmountString), outstanding: Number(state.data.readBigUInt64LE(40)) / 1e6, reserve: Math.max(0, state.lamports - rent) / 1e9 });
        setFailed(false);
      } catch { if (live) setFailed(true); }
    }
    load();
    const timer = setInterval(load, 30000);
    return () => { live = false; clearInterval(timer); };
  }, [connection]); // eslint-disable-line react-hooks/exhaustive-deps

  const cards = [
    ['Total supply', data ? fmt(data.supply) : '1,000,000', 'MARCO · fixed forever'],
    ['In circulation', data ? fmt(data.outstanding, 2) : '—', 'MARCO held outside the exchange'],
    ['SOL reserve', data ? fmt(data.reserve, 4) : '—', 'SOL backing redemptions'],
    ['Exchange rate', '10,000', 'MARCO per 1 SOL · 0% fee'],
  ];
  return (
    <>
      <div className="stat-grid" style={{ position: 'relative' }}><em style={{ position: 'absolute', top: -22, right: 0, fontStyle: 'normal', fontSize: 10.5, letterSpacing: '.08em', fontWeight: 600, opacity: .6, border: '1px solid currentColor', borderRadius: 4, padding: '1px 6px' }}>DEVNET</em>{cards.map(([k, v, s]) => <div className="stat" key={k}><span>{k}</span><strong>{v}</strong><small>{s}</small></div>)}</div>
      <p className="live">{failed ? 'Live numbers are unavailable right now (the public RPC may be busy).' : data ? 'Live from Solana devnet, refreshed every 30 seconds. These are devnet test numbers; mainnet figures would differ.' : 'Loading live numbers…'}</p>
      {addresses && (
        <ul className="addresses">
          <li><span>Exchange program</span><a href={EXPLORER('address', addresses.program)} target="_blank" rel="noreferrer">{addresses.program.toString()}</a></li>
          <li><span>MARCO mint</span><a href={EXPLORER('address', addresses.mint)} target="_blank" rel="noreferrer">{addresses.mint.toString()}</a></li>
          <li><span>SOL reserve account</span><a href={EXPLORER('address', addresses.state)} target="_blank" rel="noreferrer">{addresses.state.toString()}</a></li>
        </ul>
      )}
    </>
  );
}
