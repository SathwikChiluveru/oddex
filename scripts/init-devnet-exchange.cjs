// Explicitly devnet-only initialization. Run after building and deploying the exchange.
const fs = require('node:fs');
const anchor = require('../tests/exchange/node_modules/@coral-xyz/anchor');
const spl = require('../tests/exchange/node_modules/@solana/spl-token');
const {Keypair, PublicKey, Connection, SystemProgram, SYSVAR_RENT_PUBKEY} = require('../tests/exchange/node_modules/@solana/web3.js');

async function main() {
  const {DEVNET_RPC_URL, DEVNET_WALLET, MARCO_EXCHANGE_IDL} = process.env;
  if (!DEVNET_RPC_URL || !DEVNET_WALLET || !MARCO_EXCHANGE_IDL) throw new Error('Set DEVNET_RPC_URL, DEVNET_WALLET and MARCO_EXCHANGE_IDL');
  const connection = new Connection(DEVNET_RPC_URL, 'confirmed');
  const genesis = await connection.getGenesisHash();
  if (genesis !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG') throw new Error('Refusing non-devnet endpoint');
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(DEVNET_WALLET, 'utf8'))));
  const idl = JSON.parse(fs.readFileSync(MARCO_EXCHANGE_IDL, 'utf8'));
  const programId = new PublicKey(idl.address);
  const account = await connection.getAccountInfo(programId, 'confirmed');
  if (!account || !account.executable) throw new Error('Exchange program is not deployed at IDL address');
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(payer), {commitment:'confirmed'});
  const program = new anchor.Program(idl, provider);
  const mint = await spl.createMint(connection, payer, payer.publicKey, null, 6);
  console.log('Created devnet mint:', mint.toBase58());
  const source = await spl.createAccount(connection, payer, mint, payer.publicKey);
  await spl.mintTo(connection, payer, mint, source, payer, 1_000_000_000_000n);
  await spl.setAuthority(connection, payer, mint, payer, spl.AuthorityType.MintTokens, null);
  const [state] = PublicKey.findProgramAddressSync([Buffer.from('exchange'), mint.toBuffer()], programId);
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), mint.toBuffer()], programId);
  await program.methods.initialize().accounts({initializer:payer.publicKey, mint, source, state, vault, tokenProgram:spl.TOKEN_PROGRAM_ID, systemProgram:SystemProgram.programId, rent:SYSVAR_RENT_PUBKEY}).rpc();
  console.log(JSON.stringify({network:'devnet',program:programId.toBase58(),mint:mint.toBase58(),state:state.toBase58(),vault:vault.toBase58()},null,2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
