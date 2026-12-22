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

const METAPLEX_TOKEN_METADATA = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const RENT_SYSVAR = new PublicKey('SysvarRent111111111111111111111111111111111');
// Accounts for marco_exchange `buy`, in IDL order. The welcome NFT accounts are all PDAs or ATAs derived
// from the buyer and mint, so the buyer never supplies them. The program mints the NFT only on the first buy.
export function buyKeys(programId, mint, user, state, vault, tokenAccount) {
  const find = (seeds, id = programId) => PublicKey.findProgramAddressSync(seeds, id)[0];
  const welcomeMint = find([Buffer.from('welcome_mint'), user.toBuffer()]);
  return [
    {pubkey:user,isSigner:true,isWritable:true},
    {pubkey:mint,isSigner:false,isWritable:false},
    {pubkey:state,isSigner:false,isWritable:true},
    {pubkey:vault,isSigner:false,isWritable:true},
    {pubkey:tokenAccount,isSigner:false,isWritable:true},
    {pubkey:find([Buffer.from('holder'), user.toBuffer()]),isSigner:false,isWritable:true},
    {pubkey:find([Buffer.from('welcome_authority')]),isSigner:false,isWritable:false},
    {pubkey:welcomeMint,isSigner:false,isWritable:true},
    {pubkey:find([Buffer.from('metadata'),METAPLEX_TOKEN_METADATA.toBuffer(),welcomeMint.toBuffer(),Buffer.from('edition')],METAPLEX_TOKEN_METADATA),isSigner:false,isWritable:true},
    {pubkey:associatedAddress(welcomeMint,user),isSigner:false,isWritable:true},
    {pubkey:find([Buffer.from('metadata'),METAPLEX_TOKEN_METADATA.toBuffer(),welcomeMint.toBuffer()],METAPLEX_TOKEN_METADATA),isSigner:false,isWritable:true},
    {pubkey:METAPLEX_TOKEN_METADATA,isSigner:false,isWritable:false},
    {pubkey:TOKEN_PROGRAM_ID,isSigner:false,isWritable:false},
    {pubkey:ASSOCIATED_TOKEN_PROGRAM_ID,isSigner:false,isWritable:false},
    {pubkey:SystemProgram.programId,isSigner:false,isWritable:false},
    {pubkey:RENT_SYSVAR,isSigner:false,isWritable:false},
  ];
}
