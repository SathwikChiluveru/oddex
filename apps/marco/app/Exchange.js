'use client';
import { useState } from 'react';
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { TOKEN_PROGRAM_ID, associatedAddress, createAssociatedAccount, parseUnits, buyKeys } from '../lib/exchange.mjs';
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
  const [phase, setPhase] = useState('');
  const [status, setStatus] = useState(null); // { kind: 'ok' | 'error', text, signature }
  const buying = side === 'buy';
  const configured = Boolean(PROGRAM_ID && MINT);

  const typed = Number(amount);
  const decimals = (amount.split('.')[1] || '').length;
  const precisionError = decimals > (buying ? 9 : 6);
  const valid = /^\d+(\.\d+)?$/.test(amount) && typed > 0 && !precisionError;
  const receive = valid ? (buying ? typed * RATE : typed / RATE) : 0;
  const balance = buying ? sol : marco === null ? null : Number(marco);
  const maxAmount = balance === null ? 0 : buying ? Math.max(0, balance - FEE_BUFFER) : balance;
  const insufficient = valid && balance !== null && typed > (buying ? balance - FEE_BUFFER : balance);
  const invalidSellStep = !buying && valid && (() => { try { return parseUnits(amount, 6) % 10n !== 0n; } catch { return false; } })();
  const malformed = amount !== '' && !/^\d*\.?\d*$/.test(amount);
  const amountError = malformed ? 'Enter a number with only one decimal point.' : precisionError ? `Use at most ${buying ? 9 : 6} decimal places.` : invalidSellStep ? 'Sell in steps of 0.00001 MARCO.' : insufficient ? (buying && typed <= balance ? `Leave about ${FEE_BUFFER} SOL for fees. Max is ${fmt(Math.floor(maxAmount * 1e5) / 1e5, 5)}.` : `Your ${buying ? 'SOL' : 'MARCO'} balance is too low for this amount.`) : '';

  function flip() { setSide(buying ? 'sell' : 'buy'); setAmount(''); setStatus(null); }

  async function submit() {
    setBusy(true); setPhase('Preparing transaction…'); setStatus(null);
    let signature;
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
      if (!buying) {
        const rent = await connection.getMinimumBalanceForRentExemption(stateInfo.data.length);
        const available = BigInt(Math.max(0, stateInfo.lamports - rent));
        if (units / 10n > available) throw Error('The exchange reserve cannot cover this redemption right now. Try a smaller amount or check back later.');
      }
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('global:' + side)));
      const data = Buffer.alloc(16); data.set(hash.slice(0, 8)); data.writeBigUInt64LE(units, 8);
      const tx = new Transaction();
      if (buying && !(await connection.getAccountInfo(tokenAccount))) tx.add(createAssociatedAccount(user, tokenAccount, user, mint));
      const keys = buying ? buyKeys(program, mint, user, state, vault, tokenAccount) : [
        { pubkey: user, isSigner: true, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: state, isSigner: false, isWritable: true }, { pubkey: vault, isSigner: false, isWritable: true },
        { pubkey: tokenAccount, isSigner: false, isWritable: true }, { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ];
      tx.add(new TransactionInstruction({ programId: program, data, keys }));
      const latest = await connection.getLatestBlockhash('confirmed');
      tx.recentBlockhash = latest.blockhash; tx.feePayer = user;
      setPhase('Approve in your wallet…');
      const signed = await provider.signTransaction(tx);
      setPhase('Submitting transaction…');
      signature = await connection.sendRawTransaction(signed.serialize());
      setPhase('Confirming on Solana…');
      const done = await connection.confirmTransaction({ ...latest, signature }, 'confirmed');
      if (done.value.err) {
        setStatus({ kind: 'error', text: 'The transaction failed on chain. Check the transaction details before trying again.', signature });
        return;
      }
      setStatus({ kind: 'ok', text: buying ? `You bought ${fmt(receive)} MARCO.` : `You redeemed ${fmt(typed)} MARCO for ${fmt(receive, 9)} SOL.`, signature });
      setAmount(''); refresh();
    } catch (e) {
      const text = e?.message || 'Something went wrong.';
      const friendly = /reject|cancel|denied/i.test(text)
        ? 'You cancelled the request in your wallet. You can try again when ready.'
        : /fetch|network|429|timeout/i.test(text)
          ? 'Could not reach Solana devnet. Check your connection and try again.'
          : text;
      setStatus({ kind: 'error', text: signature ? 'Transaction submitted, but confirmation could not be verified. Check its status before trying again.' : friendly, signature });
    } finally { setBusy(false); setPhase(''); }
  }

  let label = buying ? 'Buy MARCO' : 'Sell MARCO', action = submit, disabled = busy;
  if (!configured) { label = 'Exchange not configured'; disabled = true; }
  else if (!address) { label = 'Connect wallet'; action = connect; disabled = false; }
  else if (precisionError) { label = `Use at most ${buying ? 9 : 6} decimal places`; disabled = true; }
  else if (!valid) { label = 'Enter an amount'; disabled = true; }
  else if (invalidSellStep) { label = 'Sell in steps of 0.00001 MARCO'; disabled = true; }
  else if (insufficient) { label = `Not enough ${buying ? 'SOL' : 'MARCO'}`; disabled = true; }
  else if (busy) label = phase;

  const payUnit = buying ? 'SOL' : 'MARCO', getUnit = buying ? 'MARCO' : 'SOL';
  return (
    <div className="swap" id="swap">
      <div className="swap-head">
        <div className="seg" role="group" aria-label="Trade direction">
          <button disabled={busy} aria-pressed={buying} className={buying ? 'on' : ''} onClick={() => !buying && flip()}>Buy</button>
          <button disabled={busy} aria-pressed={!buying} className={!buying ? 'on' : ''} onClick={() => buying && flip()}>Sell</button>
        </div>
        <span className="pill">Devnet · test tokens</span>
      </div>

      <div className="field">
        <span className="field-top"><span>You pay</span><span>Balance: {balance === null ? '—' : fmt(balance, buying ? 4 : 5)} {payUnit}</span></span>
        <span className="field-row">
          <input disabled={busy} maxLength={14} inputMode="decimal" placeholder="0.00" value={amount} aria-label="Amount to pay" aria-invalid={Boolean(amountError)} aria-describedby={amountError ? 'amount-error' : undefined} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '').replace(/^\./, '0.')); setStatus(null); }} />
          {address && <button disabled={busy} type="button" className="max" onClick={() => setAmount(String(Math.floor(maxAmount * 1e5) / 1e5))}>MAX</button>}
          <strong>{payUnit}</strong>
        </span>
      </div>
      <div className="field-error-slot">{amountError && <p id="amount-error" className="field-error" role="alert">{amountError}</p>}</div>

      <button disabled={busy} type="button" className="flip" onClick={flip} aria-label="Reverse direction">⇅</button>

      <div className="field">
        <span className="field-top"><span>You receive</span><span>{`Balance: ${(buying ? marco : sol) == null ? '—' : fmt(buying ? marco : sol, buying ? 5 : 4)} ${getUnit}`}</span></span>
        <span className="field-row"><output aria-label="Amount to receive">{receive && !invalidSellStep && !amountError ? fmt(receive, buying ? 6 : 9) : '0.00'}</output><strong>{getUnit}</strong></span>
      </div>

      <dl className="quote">
        <div><dt>Rate</dt><dd>{buying ? `1 SOL = ${fmt(RATE)} MARCO` : `1 MARCO = ${fmt(1 / RATE)} SOL`}</dd></div>
        <div><dt>Exchange fee</dt><dd>0%</dd></div>
        <div><dt>Network fee</dt><dd>Varies · paid in SOL</dd></div>
      </dl>

      {!address && <p className="setup-hint">New? Set Phantom to Devnet and get test SOL.</p>}
      <button type="button" className="cta" disabled={disabled} onClick={action}>{label}</button>
      {busy && <p className="fine" role="status">{phase} Please keep this page open.</p>}

      <div aria-live="polite">
        {status && <p className={`status ${status.kind}`}>{status.text}{status.signature && <> <a href={`https://explorer.solana.com/tx/${status.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View transaction ↗</a></>}</p>}
      </div>
      <p className="fine">Devnet only · Test tokens have no real value. MAX reserves 0.01 SOL for fees and possible account rent.</p>
      <details className="swap-help">
        <summary>New to Devnet? Start here</summary>
        <ol>
          <li>Install Phantom, create a wallet, and enable its Devnet network.</li>
          <li>Get test SOL from the <a href="https://faucet.solana.com/" target="_blank" rel="noreferrer">Solana faucet</a> using your wallet address.</li>
          <li>Connect your wallet, enter an amount, then approve the transaction in Phantom.</li>
        </ol>
        <p>Creating your first MARCO token account requires a SOL rent deposit. Keep some test SOL for account setup and transaction fees.</p>
      </details>
    </div>
  );
}
