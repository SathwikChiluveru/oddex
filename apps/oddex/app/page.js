'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet, CONFIG } from './Wallet';
import { useMarkets } from './Markets';
import Discover from './Discover';
import Portfolio from './Portfolio';
import MarketDetail from './MarketDetail';
import CreateMarket from './tabs/CreateMarket';
import JudgePanel from './tabs/JudgePanel';
import Groups from './tabs/Groups';
import { isJudge, shortAddr } from '../lib/chain.mjs';

const icon = d => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const TABS = [
  { id: 'discover', label: 'Discover', title: 'Discover markets', icon: icon(<><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>) },
  { id: 'bets', label: 'My Bets', title: 'My bets', icon: icon(<><path d="M4 7h16v12H4z" /><path d="M16 12h4M8 7V5h8v2" /></>) },
  { id: 'create', label: 'Create', title: 'Create a market', icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>) },
  { id: 'judge', label: 'Judge', title: 'Judge panel', icon: icon(<><path d="M12 3v18M5 7h14" /><path d="m5 7-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z" /></>) },
  { id: 'groups', label: 'Groups', title: 'Friend groups', icon: icon(<><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .6 3 2.3 3 6" /></>) },
];

function parseHash() {
  const [tab, selected] = window.location.hash.replace('#', '').split('/');
  return { tab: TABS.some(t => t.id === tab) ? tab : 'discover', selected: selected || '' };
}

function WalletMenu({ address, marcoText, supabase, session, signIn, signOut, disconnect, connect }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  if (!address) return <button className="btn btn-primary" onClick={connect}>Connect wallet</button>;
  return (
    <div className="wmenu" ref={ref}>
      <button className="btn" aria-expanded={open} aria-haspopup="true" aria-controls="wallet-menu" onClick={() => setOpen(o => !o)}><i className="dot" />{shortAddr(address)}</button>
      {open && (
        <div className="wmenu-pop" id="wallet-menu">
          <div className="wmenu-row"><small>Balance</small><b>{marcoText} MARCO</b></div>
          {supabase && <div className="wmenu-row"><small>{session ? 'Signed in' : 'Not signed in'}</small>
            {session ? <button className="chip on" onClick={() => { setOpen(false); signOut(); }}>Sign out</button> : <button className="chip" onClick={() => { setOpen(false); signIn(); }}>Sign in</button>}</div>}
          <button className="btn wmenu-btn" onClick={() => { setOpen(false); disconnect(); }}>Disconnect</button>
          <p className="wmenu-note">DEVNET: test tokens only.</p>
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const { address, marco, connect, disconnect, session, supabase, signIn, signOut, notice, setNotice } = useWallet();
  const { markets, positionsLoaded } = useMarkets();
  const [{ tab, selected }, setRoute] = useState({ tab: 'discover', selected: '' });

  useEffect(() => {
    const sync = () => setRoute(parseHash());
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const go = useCallback((nextTab, nextSelected = '') => { window.location.hash = nextSelected ? `${nextTab}/${nextSelected}` : nextTab; }, []);
  const openMarket = useCallback(key => go('discover', key), [go]);
  const closeMarket = useCallback(() => go(tab), [go, tab]);

  const mine = markets.filter(m => m.position).length;
  const judging = markets.filter(m => isJudge(m.account, address) && ['draft', 'voting'].includes(m.phase.key)).length;
  const counts = { bets: positionsLoaded ? mine : 0, judge: judging };
  const current = TABS.find(t => t.id === tab);

  return (
    <div className="shell">
      <aside className="side">
        <a className="logo" href="#discover">odd<span>ex</span><i>.</i></a>
        <div className="side-label">MENU</div>
        <nav className="tabs" aria-label="Main">
          {TABS.map(t => (
            <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
              {t.icon}<span>{t.label}</span>{counts[t.id] ? <span className="count">{counts[t.id]}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {CONFIG.marcoUrl && <><a href={CONFIG.marcoUrl}>Get MARCO ↗</a><br /></>}
          Friendly bets on Solana devnet.<br />Test tokens only. Play responsibly.
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <a className="mobile-logo" href="#discover">odd<i>ex.</i></a>
          <span className="tb-spacer" />
          <span className="net net-mob">DEVNET</span>
          <div className="tb-mob tb-mob-row">{address && <span className="bal tb-mob-bal" title="Your MARCO balance">{marco === null ? '…' : Number(marco).toLocaleString('en-US', { maximumFractionDigits: 2 })} <small>MARCO</small></span>}<WalletMenu address={address} marcoText={marco === null ? '…' : Number(marco).toLocaleString('en-US', { maximumFractionDigits: 2 })} supabase={supabase} session={session} signIn={signIn} signOut={signOut} disconnect={disconnect} connect={connect} /></div>
          <span className="net tb-desk">DEVNET</span>
          {address && <span className="bal tb-desk" title="Your MARCO balance">{marco === null ? '…' : Number(marco).toLocaleString('en-US', { maximumFractionDigits: 2 })} <small>MARCO</small></span>}
          {supabase && (session
            ? (address && <span className="tb-status tb-desk" role="status" title="Signed in to your Oddex account"><i className="dot" />Signed in</span>)
            : <button className="chip tb-desk" onClick={signIn} title="Sign in with your wallet to use friend groups"><i className="dot off" />Sign in</button>)}
          {address
            ? <button className="btn tb-desk" onClick={disconnect} title="Disconnect wallet"><i className="dot" />{shortAddr(address)}</button>
            : <button className="btn btn-primary tb-desk" onClick={connect}>Connect wallet</button>}
        </header>
        {notice && <div className="notice err banner" role="status">{notice} <button className="btn btn-ghost" style={{ padding: '2px 8px', marginLeft: 8 }} onClick={() => setNotice('')}>Dismiss</button></div>}

        <main className="content">
          {tab === 'discover' && <Discover onOpen={openMarket} onCreate={() => go('create')} />}
          {tab === 'bets' && <Portfolio onOpen={openMarket} onDiscover={() => go('discover')} />}
          {tab === 'create' && <CreateMarket />}
          {tab === 'judge' && <JudgePanel />}
          {tab === 'groups' && <Groups />}
        </main>
      </div>
      {selected && <MarketDetail address={selected} onClose={closeMarket} />}
    </div>
  );
}
