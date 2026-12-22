import Exchange from './Exchange';
import Stats from './Stats';
import MyNfts from './MyNfts';
import { ODDEX_URL } from '../lib/oddex-url';

export default function Home() {
  return (
    <main id="top">
      <a className="skip-link" href="#exchange">Skip to exchange</a>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">THE CURRENCY OF YOUR CIRCLE <span aria-hidden="true">✳</span> LIVE ON SOLANA DEVNET</p>
          <h1>IN MARCO<br /><em>WE TRUST.</em></h1>
          <p className="lede">A little currency for big predictions. Swap SOL for MARCO with your wallet, then put it where your mouth is on Oddex.</p>
          <p className="lede-short">Swap SOL for MARCO, then bet it on Oddex.</p>
          <div className="hero-actions">
            {ODDEX_URL && <a className="button button-ghost" href={ODDEX_URL}>Open Oddex ↗</a>}
            <a className="textlink" href="#tokenomics">Tokenomics ↓</a>
            <a className="textlink" href="#how">How it works ↓</a>
          </div>
        </div>
        <div className="hero-card" id="exchange"><Exchange /><p className="proof-row">Mint revoked · Fixed supply · Reserve-backed</p></div>
      </section>

      <section className="ticker"><span><span aria-hidden="true">✳</span> MINT AUTHORITY REVOKED</span><span><span aria-hidden="true">✳</span> ON-CHAIN SOL RESERVE</span><span><span aria-hidden="true">✳</span> <a href="https://github.com/SathwikChiluveru/oddex" target="_blank" rel="noreferrer" style={{color:'inherit'}}>VIEW THE CODE</a></span><span><span aria-hidden="true">✳</span> REDEEM AGAINST THE RESERVE</span></section>

      <section className="block" id="tokenomics">
        <p className="eyebrow">TOKENOMICS</p>
        <h2>Simple by <em>design.</em></h2>
        <p className="lede">One million MARCO exist, ever. Nobody can mint more, and nobody runs the exchange. The rules live in a program on Solana and every number below is read straight from the chain.</p>
        <Stats />
        <div className="steps" id="how">
          <div><b>1</b><h3>Swap</h3><p>Send SOL, get MARCO at a fixed 10,000 per SOL. The SOL stays in a reserve held by the program.</p></div>
          <div><b>2</b><h3>Play</h3><p>Use MARCO to bet on questions only your friends care about. Judges you choose settle each market.</p></div>
          <div><b>3</b><h3>Redeem</h3><p>Sell MARCO back at the same rate whenever you like, as long as the reserve holds the SOL.</p></div>
        </div>
        <p className="fine">Devnet tokens have no real value. The mint and freeze authorities are revoked, so supply can never change. Smart contracts can have bugs; these have not had an independent audit.</p>
      </section>

      <section className="block nfts-block" id="nfts"><MyNfts /></section>
      <section className="block oddex" id="oddex">
        <div>
          <p className="eyebrow">MEET THE ECOSYSTEM</p>
          <h2>Put your MARCO<br />where your <em>mouth is.</em></h2>
          <p className="lede">Will Marco be late? Will the trip actually happen? Oddex is the prediction market for the questions only your friends care about.</p>
          {ODDEX_URL ? <a className="button" href={ODDEX_URL}>Explore Oddex ↗</a> : <p className="fine">Oddex link is not configured for this deployment.</p>}
        </div>
        <div className="mini-market" role="img" aria-label="Example Oddex market: Will Marco be late to dinner? YES 67%, NO 33%">
          <small>FRIENDS ONLY <span aria-hidden="true">✳</span> EXAMPLE</small>
          <h3>Will Marco be late to dinner?</h3>
          <div className="meter"><i style={{ width: '67%' }} /></div>
          <div className="meter-labels"><b>YES 67%</b><b>NO 33%</b></div>
        </div>
      </section>

      <footer className="foot"><a className="brand" href="#top"><span className="spark" aria-hidden="true">✺</span> MARCO</a><p>For the friends. For the plot.</p><small>Devnet only · not financial advice</small></footer>
    </main>
  );
}
