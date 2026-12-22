'use client';
import { useWallet } from './Wallet';
import { ODDEX_URL } from '../lib/oddex-url';

const short = a => `${a.slice(0, 4)}…${a.slice(-4)}`;
const fmt = (n, d = 2) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d });

export default function Nav() {
  const { address, marco, sol, connect, disconnect, notice } = useWallet();
  return (
    <header className="nav">
      <a className="brand" href="#top"><span aria-hidden="true"><span className="spark">✺</span></span> MARCO</a>
      <nav aria-label="Primary">
        <a href="#exchange">Exchange</a>
        <a href="#tokenomics">Tokenomics</a>
        {ODDEX_URL && <a href={ODDEX_URL}>Oddex ↗</a>}
      </nav>
      <div className="nav-wallet">
        {address ? (
          <>
            <span className="bal" title={`${fmt(sol ?? 0, 4)} SOL`}>{marco === null ? '…' : fmt(marco)} MARCO</span>
            <button className="wallet on" onClick={disconnect} title="Disconnect"><i className="dot" />{short(address)}</button>
          </>
        ) : <button className="wallet" onClick={connect}>Connect wallet</button>}
      </div>
      {notice && <p className="nav-notice" role="status">{notice}</p>}
    </header>
  );
}
