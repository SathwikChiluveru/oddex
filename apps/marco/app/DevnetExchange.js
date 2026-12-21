'use client';
import {useState} from 'react';
import {Connection,PublicKey,SystemProgram,Transaction,TransactionInstruction,clusterApiUrl} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID,getAssociatedTokenAddress,createAssociatedTokenAccountIdempotentInstruction} from '@solana/spl-token';
import {Buffer} from 'buffer';
const programText=process.env.NEXT_PUBLIC_MARCO_PROGRAM_ID, mintText=process.env.NEXT_PUBLIC_MARCO_MINT;
const rpc=process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl('devnet');
const DEVNET_GENESIS='EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
function parseUnits(value,decimals) { if (!/^\d+(\.\d+)?$/.test(value)) throw Error('Enter a positive decimal amount.'); const [whole,fraction='']=value.split('.'); if(fraction.length>decimals) throw Error(`Use at most ${decimals} decimal places.`); const units=BigInt(whole)*10n**BigInt(decimals)+BigInt((fraction+'0'.repeat(decimals)).slice(0,decimals)); if(units<=0n||units>18446744073709551615n) throw Error('Amount is outside the allowed range.'); return units; }
export default function DevnetExchange(){
 const [side,setSide]=useState('buy'),[amount,setAmount]=useState(''),[message,setMessage]=useState(''),[balance,setBalance]=useState(null),[busy,setBusy]=useState(false);
 async function run(trade){setBusy(true);setMessage('');try{
  if(!programText||!mintText) throw Error('Devnet exchange is not configured.');
  const provider=window.phantom?.solana;if(!provider?.isPhantom) throw Error('Install Phantom to continue.');
  const connection=new Connection(rpc,'confirmed');if(await connection.getGenesisHash()!==DEVNET_GENESIS) throw Error('RPC must connect to Solana devnet.');
  const program=new PublicKey(programText),mint=new PublicKey(mintText); if(program.equals(SystemProgram.programId)||programText==='Fg6PaFpoGXkYsidMpWxTWqkZ7FEfcYkgMQHGW8DkM6p') throw Error('Configure the deployed program address.');
  const account=await connection.getAccountInfo(program);if(!account?.executable) throw Error('Configured program is not deployed on devnet.');
  const connected=await provider.connect(),user=connected.publicKey;
  const [state]=PublicKey.findProgramAddressSync([Buffer.from('exchange'),mint.toBuffer()],program);
  const [vault]=PublicKey.findProgramAddressSync([Buffer.from('vault'),mint.toBuffer()],program);
  const stateInfo=await connection.getAccountInfo(state);if(!stateInfo||!stateInfo.owner.equals(program)) throw Error('Exchange account not found.');
  const tokenAccount=await getAssociatedTokenAddress(mint,user);const current=await connection.getTokenAccountBalance(tokenAccount).catch(()=>null);setBalance(current?.value.uiAmountString||'0');
  if(!trade)return;
  const units=parseUnits(amount,side==='buy'?9:6);if(side==='sell' && units%10n!==0n) throw Error('Redeem MARCO in increments of 0.00001.');
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('global:'+side)));const data=Buffer.alloc(16);data.set(hash.slice(0,8));data.writeBigUInt64LE(units,8);
  const tx=new Transaction();if(side==='buy')tx.add(createAssociatedTokenAccountIdempotentInstruction(user,tokenAccount,user,mint));
  tx.add(new TransactionInstruction({programId:program,keys:[{pubkey:user,isSigner:true,isWritable:true},{pubkey:mint,isSigner:false,isWritable:false},{pubkey:state,isSigner:false,isWritable:true},{pubkey:vault,isSigner:false,isWritable:true},{pubkey:tokenAccount,isSigner:false,isWritable:true},{pubkey:TOKEN_PROGRAM_ID,isSigner:false,isWritable:false},{pubkey:SystemProgram.programId,isSigner:false,isWritable:false}],data}));
  const latest=await connection.getLatestBlockhash('confirmed');tx.recentBlockhash=latest.blockhash;tx.feePayer=user;const signed=await provider.signTransaction(tx);const signature=await connection.sendRawTransaction(signed.serialize());const confirmation=await connection.confirmTransaction({...latest,signature},'confirmed');if(confirmation.value.err)throw Error('Transaction failed on chain.');setMessage(`Confirmed devnet transaction: ${signature}`);
 }catch(e){setMessage(e?.message||'Unable to complete request.');}finally{setBusy(false);}}
 return <section style={{padding:'2rem'}}><h2>Devnet exchange</h2><p>Test tokens only. Requires a configured devnet mint and exchange program. Verify addresses before signing.</p>{!programText||!mintText?<p>Exchange not configured.</p>:<><button disabled={busy} onClick={()=>run(false)}>Connect and refresh balance</button><p>MARCO balance: {balance??'not loaded'}</p><label>Action <select value={side} onChange={e=>setSide(e.target.value)}><option value="buy">Buy with devnet SOL</option><option value="sell">Redeem MARCO</option></select></label> <label>Amount <input value={amount} onChange={e=>setAmount(e.target.value)} inputMode="decimal" /></label> <button disabled={busy} onClick={()=>run(true)}>{busy?'Working…':'Review in wallet'}</button></>}<p role="status">{message}</p></section>
}
