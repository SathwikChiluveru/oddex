'use client';
import {useState} from 'react';
import {createMarketClient} from '../lib/market-client.mjs';

// This interface is intentionally separate from the simulated dashboard.
export default function DevnetMarkets() {
 const [market, setMarket]=useState(''), [source,setSource]=useState(''), [stake,setStake]=useState(''), [side,setSide]=useState('0'), [message,setMessage]=useState(''), [busy,setBusy]=useState(false), [vote,setVote]=useState('1'), [draft,setDraft]=useState('');
 const enabled=process.env.NEXT_PUBLIC_ODDEX_DEVNET_ENABLED === 'true';
 const programId=process.env.NEXT_PUBLIC_ODDEX_PROGRAM_ID, mint=process.env.NEXT_PUBLIC_MARCO_MINT;
 if (!enabled) return null;
 if (!programId || !mint) return <section role="status">Devnet market tools are enabled but program and mint configuration is missing. The dashboard below remains simulated.</section>;
 async function run(action) {
   setBusy(true); setMessage('');
   try {
     const wallet=window.phantom?.solana;
     if (!wallet?.isConnected || !wallet.publicKey) throw new Error('Connect Phantom first.');
     const [{AnchorProvider,Program,BN}, {Connection,PublicKey,Keypair}] = await Promise.all([import('@coral-xyz/anchor'),import('@solana/web3.js')]);
     const response=await fetch('/oddex-market-idl.json',{cache:'no-store'});
     if (!response.ok) throw new Error('Verified market IDL is missing.');
     const idl=await response.json();
     if (idl.address !== programId) throw new Error('IDL program address does not match configuration.');
     const connection=new Connection(process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com','confirmed');
     const provider=new AnchorProvider(connection,wallet,{commitment:'confirmed'});
     const program=new Program(idl,provider);
     const client=createMarketClient({program,PublicKey,BN,expectedProgramId:programId,expectedMint:mint,tokenProgramId:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'});
     if (action==='view') { const result=await client.fetch(market); setMessage(`Verified devnet market. YES pool ${result.market.pools[0].toString()} base units, NO pool ${result.market.pools[1].toString()} base units.`); }
     if (action==='bet') { if (!/^\d+$/.test(stake)) throw new Error('Enter whole base units.'); const signature=await client.placeBet(market,Number(side),BigInt(stake),source); setMessage(`Transaction submitted: ${signature}`); }
     if (action==='claim') { const signature=await client.claim(market,source); setMessage(`Transaction submitted: ${signature}`); }
     if (action==='create') {
       const input=JSON.parse(draft);
       const keypair=Keypair.generate();
       const result=await client.createDraft({...input, maxStake:BigInt(input.maxStake), marketKeypair:keypair});
       setMarket(result.market.toString()); setMessage(`Draft ${result.market.toString()} submitted: ${result.signature}`);
     }
     if (action==='accept' || action==='acceptAppeal') { const signature=await client.acceptJudge(market,action==='acceptAppeal'); setMessage(`Transaction submitted: ${signature}`); }
     if (action==='open') { const signature=await client.openMarket(market); setMessage(`Transaction submitted: ${signature}`); }
     if (action==='vote' || action==='appealVote') { const signature=await client.vote(market,Number(vote),action==='appealVote'); setMessage(`Transaction submitted: ${signature}`); }
     if (action==='challenge') { const signature=await client.challenge(market); setMessage(`Transaction submitted: ${signature}`); }
     if (action==='propose' || action==='finalize') { const signature=await client.advance(market,action); setMessage(`Transaction submitted: ${signature}`); }

   } catch (e) { setMessage(e instanceof Error ? e.message : 'Action failed.'); } finally { setBusy(false); }
 }
 return <section aria-label="Experimental devnet markets" style={{padding:'1rem',background:'#253b31',color:'white'}}><h2>Experimental devnet market tools</h2><p>Uses devnet test tokens. The dashboard below is simulated. Enter a verified market and your MARCO token account address.</p><label>Market address <input value={market} onChange={e=>setMarket(e.target.value)} /></label><label> Token account <input value={source} onChange={e=>setSource(e.target.value)} /></label><label> Stake in base units <input inputMode="numeric" value={stake} onChange={e=>setStake(e.target.value)} /></label><label> Outcome <select value={side} onChange={e=>setSide(e.target.value)}><option value="0">Yes</option><option value="1">No</option></select></label><div><button disabled={busy||!market} onClick={()=>run('view')}>Check market</button><button disabled={busy||!market||!source||!stake} onClick={()=>run('bet')}>Place devnet bet</button><button disabled={busy||!market||!source} onClick={()=>run('claim')}>Claim devnet payout</button></div><h3>Create a devnet draft</h3><p>Provide JSON with questionHash (32 byte values), judges and appealJudges (three addresses each), bettingClosesAt, votingOpensAt, votingClosesAt, challengeClosesAt, appealClosesAt (Unix seconds), and maxStake (base units). Save the market address after submission.</p><textarea aria-label="Draft parameters JSON" value={draft} onChange={e=>setDraft(e.target.value)} /><button disabled={busy||!draft} onClick={()=>run('create')}>Create draft</button><h3>Judging and settlement</h3><label>Vote <select value={vote} onChange={e=>setVote(e.target.value)}><option value="1">Yes</option><option value="2">No</option><option value="3">Invalid</option></select></label><div>{[['accept','Accept judge role'],['acceptAppeal','Accept appeal judge role'],['open','Open market'],['vote','Submit vote'],['challenge','Challenge outcome'],['appealVote','Submit appeal vote'],['propose','Propose outcome'],['finalize','Finalize market']].map(([action,label])=><button key={action} disabled={busy||!market} onClick={()=>run(action)}>{label}</button>)}</div><p role="status">{message}</p></section>;
}
