// Devnet-only: creates a MARCO mint WITH on-chain Metaplex metadata, mints the fixed supply,
// revokes the mint authority, and initializes the marco_exchange for that mint.
// The original mint (3Lqtq7...) has no metadata and its mint authority is already revoked,
// so wallets show it as "Unknown Token". Balances on the old mint do not migrate.
//
// Usage (from the repo root):
//   DEVNET_RPC_URL=... DEVNET_WALLET=/path/to/deployer.json MARCO_EXCHANGE_IDL=docs/devnet-idl/marco_exchange.json \
//   MARCO_METADATA_URI=https://marcocoin.vercel.app/marco-token.json node scripts/create-marco-v2-mint.cjs
const fs = require('node:fs');
const anchor = require('../tests/exchange/node_modules/@coral-xyz/anchor');
const spl = require('../tests/exchange/node_modules/@solana/spl-token');
const {
  Keypair, PublicKey, Connection, SystemProgram, SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction, sendAndConfirmTransaction,
} = require('../tests/exchange/node_modules/@solana/web3.js');

const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const METAPLEX_TOKEN_METADATA = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const NAME = 'MARCO';
const SYMBOL = 'MARCO';
const SUPPLY = 1_000_000_000_000n; // 1,000,000 MARCO at 6 decimals

// Borsh-encodes a Metaplex CreateMetadataAccountV3 instruction (discriminator 33).
// Fee 0, no creators, no collection, no uses, mutable, no collection details.
function borshString(value) {
  const bytes = Buffer.from(value, 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(bytes.length);
  return Buffer.concat([len, bytes]);
}
function createMetadataV3Ix({ metadata, mint, mintAuthority, payer, updateAuthority, name, symbol, uri }) {
  const data = Buffer.concat([
    Buffer.from([33]),
    borshString(name), borshString(symbol), borshString(uri),
    Buffer.from([0, 0]), // seller_fee_basis_points u16 = 0
    Buffer.from([0]), // creators: None
    Buffer.from([0]), // collection: None
    Buffer.from([0]), // uses: None
    Buffer.from([1]), // is_mutable: true
    Buffer.from([0]), // collection_details: None
  ]);
  return new TransactionInstruction({
    programId: METAPLEX_TOKEN_METADATA,
    keys: [
      { pubkey: metadata, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: mintAuthority, isSigner: true, isWritable: false },
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: updateAuthority, isSigner: true, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}
function readMetadataName(data) {
  // Layout: key u8, update_authority [32], mint [32], then borsh-style name and symbol (padded).
  let offset = 1 + 32 + 32;
  const readStr = () => {
    const len = data.readUInt32LE(offset);
    offset += 4;
    const value = data.subarray(offset, offset + len).toString('utf8').replace(/\0+$/, '');
    offset += len;
    return value;
  };
  return { name: readStr(), symbol: readStr() };
}

async function main() {
  const { DEVNET_RPC_URL, DEVNET_WALLET, MARCO_EXCHANGE_IDL, MARCO_METADATA_URI } = process.env;
  if (!DEVNET_RPC_URL || !DEVNET_WALLET || !MARCO_EXCHANGE_IDL || !MARCO_METADATA_URI) {
    throw new Error('Set DEVNET_RPC_URL, DEVNET_WALLET, MARCO_EXCHANGE_IDL and MARCO_METADATA_URI');
  }
  if (MARCO_METADATA_URI.length > 200) throw new Error('Metadata URI too long');
  const connection = new Connection(DEVNET_RPC_URL, 'confirmed');
  if ((await connection.getGenesisHash()) !== DEVNET_GENESIS) throw new Error('Refusing non-devnet endpoint');

  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(DEVNET_WALLET, 'utf8'))));
  const idl = JSON.parse(fs.readFileSync(MARCO_EXCHANGE_IDL, 'utf8'));
  const programId = new PublicKey(idl.address);
  const programAccount = await connection.getAccountInfo(programId, 'confirmed');
  if (!programAccount || !programAccount.executable) throw new Error('Exchange program is not deployed at IDL address');

  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(payer), { commitment: 'confirmed' });
  const program = new anchor.Program(idl, provider);

  // 1. Mint with the deployer as temporary mint authority (needed to create metadata).
  const mint = await spl.createMint(connection, payer, payer.publicKey, null, 6);
  console.log('Created mint:', mint.toBase58());

  // 2. Metadata account PDA: ["metadata", metaplex program, mint].
  const [metadata] = PublicKey.findProgramAddressSync(
    [Buffer.from('metadata'), METAPLEX_TOKEN_METADATA.toBuffer(), mint.toBuffer()],
    METAPLEX_TOKEN_METADATA,
  );
  const metadataIx = createMetadataV3Ix({
    metadata, mint, mintAuthority: payer.publicKey, payer: payer.publicKey, updateAuthority: payer.publicKey,
    name: NAME, symbol: SYMBOL, uri: MARCO_METADATA_URI,
  });
  await sendAndConfirmTransaction(connection, new Transaction().add(metadataIx), [payer], { commitment: 'confirmed' });
  console.log('Created metadata account:', metadata.toBase58());

  // 3. Mint the fixed supply, then permanently revoke mint and freeze authority.
  const source = await spl.createAccount(connection, payer, mint, payer.publicKey);
  await spl.mintTo(connection, payer, mint, source, payer, SUPPLY);
  await spl.setAuthority(connection, payer, mint, payer, spl.AuthorityType.MintTokens, null);

  // 4. Initialize the exchange for the new mint (PDAs are keyed by mint).
  const [state] = PublicKey.findProgramAddressSync([Buffer.from('exchange'), mint.toBuffer()], programId);
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), mint.toBuffer()], programId);
  await program.methods.initialize().accounts({
    initializer: payer.publicKey, mint, source, state, vault,
    tokenProgram: spl.TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId, rent: SYSVAR_RENT_PUBKEY,
  }).rpc();

  // 5. Verify what wallets will read.
  const metadataAccount = await connection.getAccountInfo(metadata, 'confirmed');
  if (!metadataAccount) throw new Error('Metadata account missing after creation');
  const onChain = readMetadataName(metadataAccount.data);
  if (onChain.name !== NAME || onChain.symbol !== SYMBOL) throw new Error(`Metadata mismatch: ${JSON.stringify(onChain)}`);
  const mintInfo = await spl.getMint(connection, mint, 'confirmed');
  if (mintInfo.mintAuthority !== null || mintInfo.freezeAuthority !== null) throw new Error('Authorities not revoked');

  console.log(JSON.stringify({
    network: 'devnet', program: programId.toBase58(), mint: mint.toBase58(), metadata: metadata.toBase58(),
    state: state.toBase58(), vault: vault.toBase58(), metadataName: onChain.name, metadataSymbol: onChain.symbol,
    supply: mintInfo.supply.toString(),
  }, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
