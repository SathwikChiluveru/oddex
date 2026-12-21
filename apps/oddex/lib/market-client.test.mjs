import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMarketClient, DEVNET_GENESIS} from './market-client.mjs';
class Key {
  constructor(value) { this.value = value instanceof Key ? value.value : value; }
  toString() { return this.value; }
  toBuffer() { return new TextEncoder().encode(this.value); }
  equals(other) { return this.value === other.value; }
  static findProgramAddressSync(seeds) { return [new Key(seeds.map(x => new TextDecoder().decode(x)).join('/'))]; }
}
class BN { constructor(value) { this.value = value; } }
function setup() {
  const programId = new Key('program'); const wallet = new Key('wallet');
  let genesis = DEVNET_GENESIS, marketMint = new Key('mint'), called = false;
  const vault = Key.findProgramAddressSync([new TextEncoder().encode('vault'), new Key('market').toBuffer()])[0];
  const program = {programId, provider:{wallet:{publicKey:wallet},connection:{getGenesisHash:async()=>genesis}},account:{market:{fetch:async()=>({mint:marketMint,vault})}},methods:{placeBet:()=>({accounts:()=>({rpc:async()=>{called=true;return 'signature';}})})}};
  return {client:createMarketClient({program,PublicKey:Key,BN,expectedProgramId:'program',expectedMint:'mint',tokenProgramId:'token'}), setGenesis:x=>{genesis=x}, setMint:x=>{marketMint=new Key(x)}, wasCalled:()=>called};
}
test('bet rejects wrong network and mint before signing', async()=>{
 const x=setup(); x.setGenesis('other'); await assert.rejects(x.client.placeBet('market',0,1n,'source'),/devnet/); x.setGenesis(DEVNET_GENESIS); x.setMint('wrong'); await assert.rejects(x.client.placeBet('market',0,1n,'source'),/mint/); assert.equal(x.wasCalled(),false);
});
test('bet validates amount and submits after checks',async()=>{
 const x=setup(); await assert.rejects(x.client.placeBet('market',0,0n,'source'),/stake/); assert.equal(await x.client.placeBet('market',1,10n,'source'),'signature'); assert.equal(x.wasCalled(),true);
});

test('creation rejects duplicate judges before signing', async()=>{
 const programId=new Key('program'), wallet=new Key('wallet'); let called=false;
 const program={programId,provider:{wallet:{publicKey:wallet},connection:{getGenesisHash:async()=>DEVNET_GENESIS}},methods:{createDraft:()=>{called=true;throw new Error('unexpected')}}};
 const client=createMarketClient({program,PublicKey:Key,BN,expectedProgramId:'program',expectedMint:'mint',tokenProgramId:'token'});
 const input={marketKeypair:{publicKey:new Key('market'),secretKey:new Uint8Array([1])},questionHash:Array(32).fill(1),judges:['a','b','c'],appealJudges:['a','d','e'],bettingClosesAt:1,votingOpensAt:2,votingClosesAt:3,challengeClosesAt:4,appealClosesAt:5,maxStake:1n};
 await assert.rejects(client.createDraft(input),/distinct/); assert.equal(called,false);
});
test('uses the full devnet genesis hash', () => {
 assert.equal(DEVNET_GENESIS, 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG');
});
