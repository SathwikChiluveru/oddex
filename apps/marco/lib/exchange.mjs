import {PublicKey, SystemProgram, TransactionInstruction} from '@solana/web3.js';
import {Buffer} from 'buffer';
export const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
export function associatedAddress(mint, owner) {
  return PublicKey.findProgramAddressSync([owner.toBuffer(),TOKEN_PROGRAM_ID.toBuffer(),mint.toBuffer()],ASSOCIATED_TOKEN_PROGRAM_ID)[0];
}
export function createAssociatedAccount(payer, account, owner, mint) {
  return new TransactionInstruction({programId:ASSOCIATED_TOKEN_PROGRAM_ID,keys:[
    {pubkey:payer,isSigner:true,isWritable:true},{pubkey:account,isSigner:false,isWritable:true},
    {pubkey:owner,isSigner:false,isWritable:false},{pubkey:mint,isSigner:false,isWritable:false},
    {pubkey:SystemProgram.programId,isSigner:false,isWritable:false},{pubkey:TOKEN_PROGRAM_ID,isSigner:false,isWritable:false}
  ],data:Buffer.from([1])});
}
export function parseUnits(value,decimals) {
  if (!/^\d+(\.\d+)?$/.test(value)) throw Error('Enter a positive decimal amount.');
  const [whole,fraction='']=value.split('.');
  if(fraction.length>decimals) throw Error(`Use at most ${decimals} decimal places.`);
  const units=BigInt(whole)*10n**BigInt(decimals)+BigInt((fraction+'0'.repeat(decimals)).slice(0,decimals));
  if(units<=0n||units>18446744073709551615n) throw Error('Amount is outside the allowed range.');
  return units;
}
