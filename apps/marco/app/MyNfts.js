'use client';
import { useEffect, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { useWallet } from './Wallet';
import { TOKEN_PROGRAM_ID } from '../lib/exchange.mjs';
import { metadataAddress, parseMetadata, isNftHolding, safeHttpsUri } from '../lib/nfts.mjs';

// Lists the NFTs in the connected wallet. Only holdings with Metaplex metadata are shown, so plain
// tokens with no name (such as leftovers from a failed mint) stay hidden.
export default function MyNfts() {
  const { connection, address, connect } = useWallet();
  const [items, setItems] = useState(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!address) { setItems(null); setStatus(''); return; }
    let cancelled = false;
    (async () => {
      setStatus('Loading your NFTs…');
      try {
        const owner = new PublicKey(address);
        const accounts = await connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID });
        const holdings = accounts.value.map(a => a.account.data.parsed.info).filter(isNftHolding);
        const metadataAccounts = holdings.length
          ? await connection.getMultipleAccountsInfo(holdings.map(h => metadataAddress(new PublicKey(h.mint))))
          : [];
        const found = [];
        holdings.forEach((holding, i) => {
          const account = metadataAccounts[i];
          const meta = account ? parseMetadata(account.data) : null;
          if (meta && meta.name) found.push({ mint: holding.mint, ...meta });
        });
        const withImages = await Promise.all(found.map(async item => {
          const url = safeHttpsUri(item.uri);
          if (!url) return { ...item, image: null };
          try {
            const json = await (await fetch(url)).json();
            return { ...item, image: safeHttpsUri(json.image), description: typeof json.description === 'string' ? json.description : '' };
          } catch {
            return { ...item, image: null };
          }
        }));
        if (!cancelled) { setItems(withImages); setStatus(''); }
      } catch {
        if (!cancelled) { setItems([]); setStatus('Could not load your NFTs. The RPC may be rate-limiting; try again in a moment.'); }
      }
    })();
    return () => { cancelled = true; };
  }, [address, connection]);

  return (
    <div className="nfts">
      <p className="eyebrow">MY NFTS</p>
      <h2>Your <em>collection.</em></h2>
      {!address ? (
        <>
          <p className="lede">Connect Phantom to see the NFTs in your wallet. Your first MARCO purchase adds Marco Prime.</p>
          <button className="button button-ghost" onClick={connect}>Connect wallet</button>
        </>
      ) : (
        <>
          {status && <p className="lede">{status}</p>}
          {items && items.length === 0 && !status && (
            <p className="lede">No NFTs in this wallet yet. Buy MARCO and your first purchase adds Marco Prime.</p>
          )}
          {items && items.length > 0 && (
            <div className="nft-grid">
              {items.map(item => (
                <article className="nft-card" key={item.mint}>
                  {item.image ? <img src={item.image} alt={item.name} width="640" height="640" loading="lazy" /> : null}
                  <h3>{item.name}</h3>
                  <p>{item.symbol}{item.description ? ` · ${item.description}` : ''}</p>
                  <a href={`https://explorer.solana.com/address/${item.mint}?cluster=devnet`} target="_blank" rel="noreferrer">View on explorer</a>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
