use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke, system_instruction};
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Fg6PaFpoGXkYsidMpWxTWqkZ7FEfcYkgMQHGW8DkM6p");
const SUPPLY: u64 = 1_000_000_000_000;
const UNITS_PER_LAMPORT: u64 = 10;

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
    pub fn buy(ctx: Context<Trade>, lamports: u64) -> Result<()> {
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
pub struct Trade<'info> {
    #[account(mut)] pub user: Signer<'info>,
    #[account(address = state.mint)] pub mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"exchange", mint.key().as_ref()], bump = state.bump)] pub state: Account<'info, Exchange>,
    #[account(mut, seeds = [b"vault", mint.key().as_ref()], bump, token::mint = mint, token::authority = state)] pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = user)] pub user_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>, pub system_program: Program<'info, System>,
}
#[account] pub struct Exchange { pub mint: Pubkey, pub outstanding: u64, pub bump: u8 }
#[error_code] pub enum ExchangeError { InvalidMint, InvalidAmount, Overflow, InsufficientInventory, InsufficientReserve }

#[cfg(test)] mod tests {
    use super::*;
    #[test] fn conversion_exact() { assert_eq!(to_units(100).unwrap(), 1000); assert!(to_units(u64::MAX).is_err()); }
}

