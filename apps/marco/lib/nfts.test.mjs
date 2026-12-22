import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PublicKey} from '@solana/web3.js';
import {metadataAddress, parseMetadata, isNftHolding, safeHttpsUri} from './nfts.mjs';

function metadataBytes(name, symbol, uri) {
  const parts = [Buffer.from([4]), Buffer.alloc(64)];
  for (const text of [name, symbol, uri]) {
    const bytes = Buffer.from(text, 'utf8');
    const length = Buffer.alloc(4);
    length.writeUInt32LE(bytes.length);
    parts.push(length, bytes, Buffer.alloc(0));
  }
  return Buffer.concat(parts);
}

test('metadata PDA matches the derivation used by the on-chain program', () => {
  const mint = new PublicKey('4cyiCQdSHHeizn2S8CJAcxJjeSxUVsJqWpZsGEA2YfEn');
  assert.equal(metadataAddress(mint).toBase58(), '91P6ysbMfZ8snAugYgceu63Ee6Xf8QZfMwkdD1qMefp8');
});

test('parseMetadata reads name, symbol and uri', () => {
  const data = metadataBytes('Marco Prime', 'MPRIME', 'https://marcocoin.vercel.app/marco-prime.json');
  assert.deepEqual(parseMetadata(data), {name: 'Marco Prime', symbol: 'MPRIME', uri: 'https://marcocoin.vercel.app/marco-prime.json'});
});

test('parseMetadata rejects truncated or oversized data', () => {
  assert.equal(parseMetadata(Buffer.alloc(40)), null);
  const data = metadataBytes('Marco Prime', 'MPRIME', 'https://x.example/a.json');
  assert.equal(parseMetadata(data.subarray(0, data.length - 5)), null);
  const bad = Buffer.alloc(200); bad.writeUInt32LE(9999, 65);
  assert.equal(parseMetadata(bad), null);
});

test('isNftHolding accepts one whole unit with 0 decimals only', () => {
  assert.equal(isNftHolding({tokenAmount: {decimals: 0, amount: '1'}}), true);
  assert.equal(isNftHolding({tokenAmount: {decimals: 6, amount: '1000000'}}), false);
  assert.equal(isNftHolding({tokenAmount: {decimals: 0, amount: '2'}}), false);
  assert.equal(isNftHolding(undefined), false);
});

test('safeHttpsUri only allows https', () => {
  assert.equal(safeHttpsUri('https://marcocoin.vercel.app/marco-prime.json'), 'https://marcocoin.vercel.app/marco-prime.json');
  assert.equal(safeHttpsUri('http://example.com/a.json'), null);
  assert.equal(safeHttpsUri('javascript:alert(1)'), null);
  assert.equal(safeHttpsUri('not a url'), null);
});
