// Devnet-only: mints one standard Marco Prime NFT (Metaplex metadata + master edition, max supply 0)
// directly into a recipient's wallet, paid for and signed by the deployer key. Used for gifts outside the
// first-buy flow, for example a wallet that already received the older token-only welcome NFT.
//
// Usage (from the repo root):
//   DEVNET_RPC_URL=... DEVNET_WALLET=/path/to/deployer.json RECIPIENT=<pubkey> \
//   MARCO_METADATA_URI=https://marcocoin.vercel.app/marco-prime.json node scripts/mint-welcome-gift.cjs
const fs = require('node:fs');
const spl = require('../tests/exchange/node_modules/@solana/spl-token');
const {
  Keypair, PublicKey, Connection, SystemProgram, SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction, sendAndConfirmTransaction,
} = require('../tests/exchange/node_modules/@solana/web3.js');

const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const METAPLEX_TOKEN_METADATA = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const NAME = 'Marco Prime';
const SYMBOL = 'MPRIME';

function borshString(value) {
  const bytes = Buffer.from(value, 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(bytes.length);
  return Buffer.concat([len, bytes]);
}

async function main() {
  const { DEVNET_RPC_URL, DEVNET_WALLET, RECIPIENT, MARCO_METADATA_URI } = process.env;
  if (!DEVNET_RPC_URL || !DEVNET_WALLET || !RECIPIENT || !MARCO_METADATA_URI) {
    throw new Error('Set DEVNET_RPC_URL, DEVNET_WALLET, RECIPIENT and MARCO_METADATA_URI');
  }
  const connection = new Connection(DEVNET_RPC_URL, 'confirmed');
  if ((await connection.getGenesisHash()) !== DEVNET_GENESIS) throw new Error('Refusing non-devnet endpoint');
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(DEVNET_WALLET, 'utf8'))));
  const recipient = new PublicKey(RECIPIENT);

  // 1. Mint: 0 decimals, deployer as mint and freeze authority (the master edition takes both over).
  const mint = await spl.createMint(connection, payer, payer.publicKey, payer.publicKey, 0);
  console.log('Created NFT mint:', mint.toBase58());

  // 3. Metaplex metadata, not mutable, no creators.
  const [metadata] = PublicKey.findProgramAddressSync([Buffer.from('metadata'), METAPLEX_TOKEN_METADATA.toBuffer(), mint.toBuffer()], METAPLEX_TOKEN_METADATA);
  const metadataData = Buffer.concat([
    Buffer.from([33]), borshString(NAME), borshString(SYMBOL), borshString(MARCO_METADATA_URI),
    Buffer.from([0, 0, 0, 0, 0, 0, 0]), // fee 0, creators None, collection None, uses None, is_mutable false, collection_details None
  ]);
  const metadataIx = new TransactionInstruction({
    programId: METAPLEX_TOKEN_METADATA,
    keys: [
      { pubkey: metadata, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: true },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: metadataData,
  });
  await sendAndConfirmTransaction(connection, new Transaction().add(metadataIx), [payer], { commitment: 'confirmed' });

  // 2b. Recipient token account (paid by the deployer), then one token (the master edition needs supply 1).
  const tokens = await spl.getOrCreateAssociatedTokenAccount(connection, payer, mint, recipient);
  await spl.mintTo(connection, payer, mint, tokens.address, payer, 1);


  // 4. Master edition, max supply 0: standard NFT, no prints. The edition PDA takes mint and freeze authority.
  const [edition] = PublicKey.findProgramAddressSync([Buffer.from('metadata'), METAPLEX_TOKEN_METADATA.toBuffer(), mint.toBuffer(), Buffer.from('edition')], METAPLEX_TOKEN_METADATA);
  const editionData = Buffer.alloc(10);
  editionData[0] = 17; editionData[1] = 1; editionData.writeBigUInt64LE(0n, 2);
  const editionIx = new TransactionInstruction({
    programId: METAPLEX_TOKEN_METADATA,
    keys: [
      { pubkey: edition, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: true },
      { pubkey: metadata, isSigner: false, isWritable: true },
      { pubkey: spl.TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: editionData,
  });
  await sendAndConfirmTransaction(connection, new Transaction().add(editionIx), [payer], { commitment: 'confirmed' });

  const mintInfo = await spl.getMint(connection, mint, 'confirmed');
  const balance = await connection.getTokenAccountBalance(tokens.address, 'confirmed');
  console.log(JSON.stringify({
    network: 'devnet', mint: mint.toBase58(), recipient: recipient.toBase58(), recipientToken: tokens.address.toBase58(),
    metadata: metadata.toBase58(), edition: edition.toBase58(), supply: mintInfo.supply.toString(),
    recipientBalance: balance.value.uiAmountString,
  }, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
