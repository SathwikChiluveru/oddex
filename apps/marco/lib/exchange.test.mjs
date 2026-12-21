import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PublicKey} from '@solana/web3.js';
import {associatedAddress,createAssociatedAccount,parseUnits} from './exchange.mjs';
test('associated account derivation and instruction match SPL reference',()=>{
 const owner=new PublicKey('11111111111111111111111111111111'),mint=new PublicKey('So11111111111111111111111111111111111111112');
 const address=associatedAddress(mint,owner); assert.equal(address.toBase58(),'aqxoAhCwpy3oB1BpNw9hL1HdLYLgPpbPjzxDrrQj3Fs');
 const ix=createAssociatedAccount(owner,address,owner,mint); assert.equal(ix.programId.toBase58(),'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
 assert.deepEqual(ix.keys.map(k=>k.pubkey.toBase58()),[owner.toBase58(),address.toBase58(),owner.toBase58(),mint.toBase58(),'11111111111111111111111111111111','TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA']);assert.deepEqual([...ix.data],[1]);assert.deepEqual(ix.keys.map(k=>[k.isSigner,k.isWritable]),[[true,true],[false,true],[false,false],[false,false],[false,false],[false,false]]);
});
test('decimal parsing uses exact units and rejects unsupported amounts',()=>{
 assert.equal(parseUnits('0.000000001',9),1n);assert.equal(parseUnits('10.00001',6),10000010n);
 for(const input of ['0','-1','1e3','0.0000000001','18446744073709551616']) assert.throws(()=>parseUnits(input,9));
});

