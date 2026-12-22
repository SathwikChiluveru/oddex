import {PublicKey} from '@solana/web3.js';

export const METAPLEX_TOKEN_METADATA = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');

// Metaplex metadata PDA for a mint: ["metadata", program, mint].
export function metadataAddress(mint) {
  return PublicKey.findProgramAddressSync([Buffer.from('metadata'), METAPLEX_TOKEN_METADATA.toBuffer(), mint.toBuffer()], METAPLEX_TOKEN_METADATA)[0];
}

// Reads name, symbol and uri from a Metaplex metadata account. Returns null if the data is malformed.
export function parseMetadata(data) {
  try {
    let offset = 1 + 32 + 32; // key, update authority, mint
    const readString = () => {
      const length = data.readUInt32LE(offset);
      offset += 4;
      if (length > 200 || offset + length > data.length) throw new Error('bad string');
      const value = data.subarray(offset, offset + length).toString('utf8').replace(/\0/g, '');
      offset += length;
      return value;
    };
    return {name: readString(), symbol: readString(), uri: readString()};
  } catch {
    return null;
  }
}

// A token holding that looks like a standard NFT: 0 decimals and exactly one unit.
export function isNftHolding(info) {
  return info?.tokenAmount?.decimals === 0 && info.tokenAmount.amount === '1';
}

// Only https URIs are fetched, so metadata cannot point the page at other schemes.
export function safeHttpsUri(uri) {
  try {
    const url = new URL(uri);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
