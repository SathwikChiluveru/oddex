'use client';
import { useState } from 'react';
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { TOKEN_PROGRAM_ID, associatedAddress, createAssociatedAccount, parseUnits } from '../lib/exchange.mjs';
import { useWallet, PROGRAM_ID, MINT } from './Wallet';

const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const RATE = 10000;
const FEE_BUFFER = 0.01; // keep some SOL for network fees and the token account rent
const fmt = (n, d = 6) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d });

export default function Exchange() {
  const { provider, address, sol, marco, connection, connect, refresh } = useWallet();
  const [side, setSide] = useState('buy');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // { kind: 'ok' | 'error', text, signature }
  const buying = side === 'buy';
  const configured = Boolean(PROGRAM_ID && MINT);

  const typed = Number(amount);
  const valid = /^\d*\.?\d+$/.test(amount) && typed > 0;
  const receive = valid ? (buying ? typed * RATE : typed / RATE) : 0;
  const balance = buying ? sol : marco === null ? null : Number(marco);
  const maxAmount = balance === null ? 0 : buying ? Math.max(0, balance - FEE_BUFFER) : balance;
  const insufficient = valid && balance !== null && typed > (buying ? balance - FEE_BUFFER : balance);

  function flip() { setSide(buying ? 'sell' : 'buy'); setAmount(''); setStatus(null); }

  async function submit() {
    setBusy(true); setStatus(null);
    try {
      if (!provider) throw Error('Phantom was not found.');
      if (await connection.getGenesisHash() !== DEVNET_GENESIS) throw Error('The RPC endpoint is not Solana devnet.');
      const program = new PublicKey(PROGRAM_ID), mint = new PublicKey(MINT), user = new PublicKey(address);
      const info = await connection.getAccountInfo(program);
      if (!info?.executable) throw Error('The exchange program is not deployed on devnet.');
      const [state] = PublicKey.findProgramAddressSync([Buffer.from('exchange'), mint.toBuffer()], program);
      const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), mint.toBuffer()], program);
      const stateInfo = await connection.getAccountInfo(state);
      if (!stateInfo || !stateInfo.owner.equals(program)) throw Error('Exchange account not found.');
      const tokenAccount = associatedAddress(mint, user);
      const units = parseUnits(amount, buying ? 9 : 6);
      if (!buying && units % 10n !== 0n) throw Error('Sell MARCO in steps of 0.00001.');
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('global:' + side)));
      const data = Buffer.alloc(16); data.set(hash.slice(0, 8)); data.writeBigUInt64LE(units, 8);
      const tx = new Transaction();
      if (buying && !(await connection.getAccountInfo(tokenAccount))) tx.add(createAssociatedAccount(user, tokenAccount, user, mint));
      tx.add(new TransactionInstruction({ programId: program, data, keys: [
        { pubkey: user, isSigner: true, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: state, isSigner: false, isWritable: true }, { pubkey: vault, isSigner: false, isWritable: true },
        { pubkey: tokenAccount, isSigner: false, isWritable: true }, { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ] }));
      const latest = await connection.getLatestBlockhash('confirmed');
      tx.recentBlockhash = latest.blockhash; tx.feePayer = user;
      const signed = await provider.signTransaction(tx);
      const signature = await connection.sendRawTransaction(signed.serialize());
      const done = await connection.confirmTransaction({ ...latest, signature }, 'confirmed');
      if (done.value.err) throw Error('The transaction failed on chain.');
      setStatus({ kind: 'ok', text: buying ? `You bought ${fmt(receive)} MARCO.` : `You redeemed ${fmt(typed)} MARCO for ${fmt(receive, 9)} SOL.`, signature });
      setAmount(''); refresh();
    } catch (e) {
      const text = e?.message || 'Something went wrong.';
      setStatus({ kind: 'error', text: /reject|cancel|denied/i.test(text) ? 'You cancelled the request in your wallet.' : text });
    } finally { setBusy(false); }
  }

  let label = buying ? 'Buy MARCO' : 'Sell MARCO', action = submit, disabled = busy;
  if (!configured) { label = 'Exchange not configured'; disabled = true; }
  else if (!address) { label = 'Connect wallet'; action = connect; disabled = false; }
  else if (!valid) { label = 'Enter an amount'; disabled = true; }
  else if (insufficient) { label = `Not enough ${buying ? 'SOL' : 'MARCO'}`; disabled = true; }
  else if (busy) label = 'Waiting for wallet…';

  const payUnit = buying ? 'SOL' : 'MARCO', getUnit = buying ? 'MARCO' : 'SOL';
  return (
    <div className="swap" id="swap">
      <div className="swap-head">
        <div className="seg" role="tablist" aria-label="Trade direction">
          <button role="tab" aria-selected={buying} className={buying ? 'on' : ''} onClick={() => !buying && flip()}>Buy</button>
          <button role="tab" aria-selected={!buying} className={!buying ? 'on' : ''} onClick={() => buying && flip()}>Sell</button>
        </div>
        <span className="pill">Devnet · test tokens</span>
      </div>

      <label className="field">
        <span className="field-top"><span>You pay</span><span>Balance: {balance === null ? '—' : fmt(balance, buying ? 4 : 5)} {payUnit}</span></span>
        <span className="field-row">
          <input inputMode="decimal" placeholder="0.00" value={amount} aria-label="Amount to pay" onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setStatus(null); }} />
          {address && <button type="button" className="max" onClick={() => setAmount(String(Math.floor(maxAmount * 1e5) / 1e5))}>MAX</button>}
          <strong>{payUnit}</strong>
        </span>
      </label>

      <button type="button" className="flip" onClick={flip} aria-label="Reverse direction">⇅</button>

      <div className="field">
        <span className="field-top"><span>You receive</span><span>{buying ? `Balance: ${marco === null ? '—' : fmt(marco, 5)} MARCO` : ''}</span></span>
        <span className="field-row"><output aria-label="Amount to receive">{receive ? fmt(receive, buying ? 2 : 9) : '0.00'}</output><strong>{getUnit}</strong></span>
      </div>

      <dl className="quote">
        <div><dt>Rate</dt><dd>1 SOL = {fmt(RATE)} MARCO</dd></div>
        <div><dt>Exchange fee</dt><dd>0%</dd></div>
        <div><dt>Network fee</dt><dd>~0.000005 SOL</dd></div>
      </dl>

      <button type="button" className="cta" disabled={disabled} onClick={action}>{label}</button>

      <div aria-live="polite">
        {status && <p className={`status ${status.kind}`}>{status.text}{status.signature && <> <a href={`https://explorer.solana.com/tx/${status.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View transaction ↗</a></>}</p>}
      </div>
      <p className="fine">Your wallet must be on <b>Devnet</b>. Need devnet SOL? Use a Solana devnet faucet. These tokens have no real value.</p>
    </div>
  );
}
