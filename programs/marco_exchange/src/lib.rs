use anchor_lang::prelude::*;
use anchor_lang::solana_program::{instruction::{AccountMeta, Instruction}, program::{invoke, invoke_signed}, system_instruction};
use anchor_lang::system_program;
use anchor_spl::associated_token::{self, AssociatedToken, Create};
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("8pZ7xwH1oMdHsmLJPGzT1dduk5gFqBHfyZaTYunWbFFo");
const SUPPLY: u64 = 1_000_000_000_000;
const UNITS_PER_LAMPORT: u64 = 10;
const MINT_ACCOUNT_LEN: u64 = 82; // SPL Token mint account size

// Welcome NFT given once per wallet on its first MARCO buy. Metaplex Token Metadata program.
const METAPLEX_TOKEN_METADATA: Pubkey = anchor_lang::solana_program::pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const WELCOME_NAME: &str = "Marco Prime";
const WELCOME_SYMBOL: &str = "MPRIME";
const WELCOME_URI: &str = "https://marcocoin.vercel.app/marco-prime.json";

#[program]
pub mod marco_exchange {
    use super::*;
    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        require!(ctx.accounts.mint.decimals == 6 && ctx.accounts.mint.supply == SUPPLY, ExchangeError::InvalidMint);
        require!(ctx.accounts.mint.mint_authority.is_none() && ctx.accounts.mint.freeze_authority.is_none(), ExchangeError::InvalidMint);
        require!(ctx.accounts.source.amount == SUPPLY, ExchangeError::InvalidMint);
        let state = &mut ctx.accounts.state;
        state.mint = ctx.accounts.mint.key();
        state.outstanding = 0;
        state.bump = ctx.bumps.state;
        token::transfer(CpiContext::new(ctx.accounts.token_program.to_account_info(), Transfer {
            from: ctx.accounts.source.to_account_info(), to: ctx.accounts.vault.to_account_info(), authority: ctx.accounts.initializer.to_account_info(),
        }), SUPPLY)?;
        Ok(())
    }
    pub fn buy(ctx: Context<Buy>, lamports: u64) -> Result<()> {
        require!(lamports > 0, ExchangeError::InvalidAmount);
        let units = to_units(lamports)?;
        let outstanding = ctx.accounts.state.outstanding.checked_add(units).ok_or(ExchangeError::Overflow)?;
        require!(outstanding <= SUPPLY, ExchangeError::InsufficientInventory);
        invoke(&system_instruction::transfer(&ctx.accounts.user.key(), &ctx.accounts.state.key(), lamports), &[
            ctx.accounts.user.to_account_info(), ctx.accounts.state.to_account_info(), ctx.accounts.system_program.to_account_info()
        ])?;
        let bump = [ctx.accounts.state.bump];
        let mint_key = ctx.accounts.mint.key();
        let seeds: &[&[u8]] = &[b"exchange", mint_key.as_ref(), &bump];
        token::transfer(CpiContext::new_with_signer(ctx.accounts.token_program.to_account_info(), Transfer {
            from: ctx.accounts.vault.to_account_info(), to: ctx.accounts.user_tokens.to_account_info(), authority: ctx.accounts.state.to_account_info(),
        }, &[seeds]), units)?;
        ctx.accounts.state.outstanding = outstanding;
        // First buy by this wallet: mint the welcome NFT in the same transaction. Repeat buys skip this.
        ctx.accounts.holder.bump = ctx.bumps.holder;
        if !ctx.accounts.holder.welcomed {
            mint_welcome_nft(&ctx)?;
            ctx.accounts.holder.welcomed = true;
        }
        Ok(())
    }
    pub fn sell(ctx: Context<Trade>, units: u64) -> Result<()> {
        require!(units > 0 && units % UNITS_PER_LAMPORT == 0, ExchangeError::InvalidAmount);
        let remaining = ctx.accounts.state.outstanding.checked_sub(units).ok_or(ExchangeError::InvalidAmount)?;
        let lamports = units / UNITS_PER_LAMPORT;
        let rent = Rent::get()?.minimum_balance(ctx.accounts.state.to_account_info().data_len());
        require!(ctx.accounts.state.to_account_info().lamports().checked_sub(lamports).ok_or(ExchangeError::InsufficientReserve)? >= rent, ExchangeError::InsufficientReserve);
        token::transfer(CpiContext::new(ctx.accounts.token_program.to_account_info(), Transfer {
            from: ctx.accounts.user_tokens.to_account_info(), to: ctx.accounts.vault.to_account_info(), authority: ctx.accounts.user.to_account_info(),
        }), units)?;
        **ctx.accounts.state.to_account_info().try_borrow_mut_lamports()? -= lamports;
        **ctx.accounts.user.to_account_info().try_borrow_mut_lamports()? += lamports;
        ctx.accounts.state.outstanding = remaining;
        Ok(())
    }
}

fn to_units(lamports: u64) -> Result<u64> { lamports.checked_mul(UNITS_PER_LAMPORT).ok_or(error!(ExchangeError::Overflow)) }

// Creates a 0-decimal NFT mint for this buyer, mints one token to them, writes Metaplex metadata
// (not mutable), then creates a master edition with max supply 0 (standard NFT, supply fixed at one).
// Every step is signed by the welcome_authority PDA.
fn mint_welcome_nft(ctx: &Context<Buy>) -> Result<()> {
    let user_key = ctx.accounts.user.key();
    let mint_key = ctx.accounts.welcome_mint.key();
    let mint_seeds: &[&[u8]] = &[b"welcome_mint", user_key.as_ref(), &[ctx.bumps.welcome_mint]];
    let authority_key = ctx.accounts.welcome_authority.key();
    let authority_seeds: &[&[u8]] = &[b"welcome_authority", &[ctx.bumps.welcome_authority]];

    let expected_tokens = associated_token::get_associated_token_address(&user_key, &mint_key);
    require_keys_eq!(ctx.accounts.welcome_tokens.key(), expected_tokens, ExchangeError::InvalidMint);
    let (expected_metadata, _) = Pubkey::find_program_address(&[b"metadata", METAPLEX_TOKEN_METADATA.as_ref(), mint_key.as_ref()], &METAPLEX_TOKEN_METADATA);
    require_keys_eq!(ctx.accounts.welcome_metadata.key(), expected_metadata, ExchangeError::InvalidMint);

    // 1. Allocate and initialize the mint (0 decimals). Mint and freeze authority start as the welcome_authority
    // PDA: Metaplex requires a freeze authority to create a master edition; the edition then takes it over, as for standard NFTs.
    let mint_rent = Rent::get()?.minimum_balance(MINT_ACCOUNT_LEN as usize);
    system_program::create_account(CpiContext::new_with_signer(ctx.accounts.system_program.to_account_info(), system_program::CreateAccount {
        from: ctx.accounts.user.to_account_info(), to: ctx.accounts.welcome_mint.to_account_info(),
    }, &[mint_seeds]), mint_rent, MINT_ACCOUNT_LEN, &ctx.accounts.token_program.key())?;
    token::initialize_mint2(CpiContext::new(ctx.accounts.token_program.to_account_info(), token::InitializeMint2 {
        mint: ctx.accounts.welcome_mint.to_account_info(),
    }), 0, &authority_key, Some(&authority_key))?;

    // 2. Create the buyer's token account and mint exactly one token to it.
    associated_token::create_idempotent(CpiContext::new(ctx.accounts.associated_token_program.to_account_info(), Create {
        payer: ctx.accounts.user.to_account_info(), associated_token: ctx.accounts.welcome_tokens.to_account_info(),
        authority: ctx.accounts.user.to_account_info(), mint: ctx.accounts.welcome_mint.to_account_info(),
        system_program: ctx.accounts.system_program.to_account_info(), token_program: ctx.accounts.token_program.to_account_info(),
    }))?;
    token::mint_to(CpiContext::new_with_signer(ctx.accounts.token_program.to_account_info(), token::MintTo {
        mint: ctx.accounts.welcome_mint.to_account_info(), to: ctx.accounts.welcome_tokens.to_account_info(),
        authority: ctx.accounts.welcome_authority.to_account_info(),
    }, &[authority_seeds]), 1)?;

    // 3. Metaplex CreateMetadataAccountV3 (discriminator 33): name, symbol, uri, no creators, not mutable.
    let mut data = vec![33u8];
    for text in [WELCOME_NAME, WELCOME_SYMBOL, WELCOME_URI] {
        data.extend_from_slice(&(text.len() as u32).to_le_bytes());
        data.extend_from_slice(text.as_bytes());
    }
    data.extend_from_slice(&[0, 0]); // seller_fee_basis_points = 0
    data.push(0); // creators: None
    data.push(0); // collection: None
    data.push(0); // uses: None
    data.push(0); // is_mutable: false
    data.push(0); // collection_details: None
    let metadata_ix = Instruction {
        program_id: METAPLEX_TOKEN_METADATA,
        accounts: vec![
            AccountMeta::new(expected_metadata, false),
            AccountMeta::new_readonly(mint_key, false),
            AccountMeta::new_readonly(authority_key, true),
            AccountMeta::new(user_key, true),
            AccountMeta::new_readonly(authority_key, true),
            AccountMeta::new_readonly(system_program::ID, false),
            AccountMeta::new_readonly(anchor_lang::solana_program::sysvar::rent::ID, false),
        ],
        data,
    };
    invoke_signed(&metadata_ix, &[
        ctx.accounts.welcome_metadata.to_account_info(), ctx.accounts.welcome_mint.to_account_info(),
        ctx.accounts.welcome_authority.to_account_info(), ctx.accounts.user.to_account_info(),
        ctx.accounts.system_program.to_account_info(), ctx.accounts.rent.to_account_info(),
        ctx.accounts.metadata_program.to_account_info(),
    ], &[authority_seeds])?;

    // 4. Metaplex CreateMasterEditionV3 (discriminator 17) with max supply 0. This makes the token a
    // standard NFT (wallets show it as a collectible) and fixes the supply at one: the edition PDA
    // becomes the mint authority and can never print another copy.
    let (expected_edition, _) = Pubkey::find_program_address(&[b"metadata", METAPLEX_TOKEN_METADATA.as_ref(), mint_key.as_ref(), b"edition"], &METAPLEX_TOKEN_METADATA);
    require_keys_eq!(ctx.accounts.welcome_edition.key(), expected_edition, ExchangeError::InvalidMint);
    let mut edition_data = vec![17u8];
    edition_data.push(1); // max_supply: Some
    edition_data.extend_from_slice(&0u64.to_le_bytes()); // max_supply = 0 (no prints)
    let edition_ix = Instruction {
        program_id: METAPLEX_TOKEN_METADATA,
        accounts: vec![
            AccountMeta::new(expected_edition, false),
            AccountMeta::new(mint_key, false),
            AccountMeta::new_readonly(authority_key, true),
            AccountMeta::new_readonly(authority_key, true),
            AccountMeta::new(user_key, true),
            AccountMeta::new(expected_metadata, false),
            AccountMeta::new_readonly(ctx.accounts.token_program.key(), false),
            AccountMeta::new_readonly(system_program::ID, false),
            AccountMeta::new_readonly(anchor_lang::solana_program::sysvar::rent::ID, false),
        ],
        data: edition_data,
    };
    invoke_signed(&edition_ix, &[
        ctx.accounts.welcome_edition.to_account_info(), ctx.accounts.welcome_mint.to_account_info(),
        ctx.accounts.welcome_authority.to_account_info(), ctx.accounts.user.to_account_info(),
        ctx.accounts.welcome_metadata.to_account_info(), ctx.accounts.token_program.to_account_info(),
        ctx.accounts.system_program.to_account_info(), ctx.accounts.rent.to_account_info(),
        ctx.accounts.metadata_program.to_account_info(),
    ], &[authority_seeds])?;
    Ok(())
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)] pub initializer: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = initializer)] pub source: Account<'info, TokenAccount>,
    #[account(init, payer = initializer, space = 8 + 32 + 8 + 1, seeds = [b"exchange", mint.key().as_ref()], bump)] pub state: Account<'info, Exchange>,
    #[account(init, payer = initializer, seeds = [b"vault", mint.key().as_ref()], bump, token::mint = mint, token::authority = state)] pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>, pub system_program: Program<'info, System>, pub rent: Sysvar<'info, Rent>,
}
#[derive(Accounts)]
pub struct Buy<'info> {
    #[account(mut)] pub user: Signer<'info>,
    #[account(address = state.mint)] pub mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"exchange", mint.key().as_ref()], bump = state.bump)] pub state: Account<'info, Exchange>,
    #[account(mut, seeds = [b"vault", mint.key().as_ref()], bump, token::mint = mint, token::authority = state)] pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = user)] pub user_tokens: Account<'info, TokenAccount>,
    #[account(init_if_needed, payer = user, space = 8 + 1 + 1, seeds = [b"holder", user.key().as_ref()], bump)] pub holder: Account<'info, Holder>,
    /// CHECK: PDA that signs welcome NFT mint, metadata and revocation. Seeds are checked by Anchor.
    #[account(seeds = [b"welcome_authority"], bump)] pub welcome_authority: UncheckedAccount<'info>,
    /// CHECK: per-buyer welcome NFT mint, created in mint_welcome_nft on first buy only. Seeds are checked by Anchor.
    #[account(mut, seeds = [b"welcome_mint", user.key().as_ref()], bump)] pub welcome_mint: UncheckedAccount<'info>,
    /// CHECK: Metaplex master edition PDA for the welcome NFT. Address is checked in mint_welcome_nft.
    #[account(mut)] pub welcome_edition: UncheckedAccount<'info>,
    /// CHECK: buyer's token account for the welcome NFT. Address is checked in mint_welcome_nft.
    #[account(mut)] pub welcome_tokens: UncheckedAccount<'info>,
    /// CHECK: Metaplex metadata PDA for the welcome NFT. Address is checked in mint_welcome_nft.
    #[account(mut)] pub welcome_metadata: UncheckedAccount<'info>,
    /// CHECK: must be the Metaplex Token Metadata program.
    #[account(address = METAPLEX_TOKEN_METADATA)] pub metadata_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>, pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>, pub rent: Sysvar<'info, Rent>,
}
#[derive(Accounts)]
pub struct Trade<'info> {
    #[account(mut)] pub user: Signer<'info>,
    #[account(address = state.mint)] pub mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"exchange", mint.key().as_ref()], bump = state.bump)] pub state: Account<'info, Exchange>,
    #[account(mut, seeds = [b"vault", mint.key().as_ref()], bump, token::mint = mint, token::authority = state)] pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = user)] pub user_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>, pub system_program: Program<'info, System>,
}
#[account] pub struct Exchange { pub mint: Pubkey, pub outstanding: u64, pub bump: u8 }
#[account] pub struct Holder { pub welcomed: bool, pub bump: u8 }
#[error_code] pub enum ExchangeError { InvalidMint, InvalidAmount, Overflow, InsufficientInventory, InsufficientReserve }

#[cfg(test)] mod tests {
    use super::*;
    #[test] fn conversion_exact() { assert_eq!(to_units(100).unwrap(), 1000); assert!(to_units(u64::MAX).is_err()); }
}
