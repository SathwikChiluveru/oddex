use anchor_lang::prelude::*;

// Placeholder only. Generate and configure a dedicated program key before deployment.
declare_id!("11111111111111111111111111111111");

#[program]
pub mod oddex_markets {
    use super::*;

    /// Creates an inert draft. This prototype does not accept or custody funds.
    pub fn create_draft(
        ctx: Context<CreateDraft>,
        question_hash: [u8; 32],
        judges: [Pubkey; 3],
        betting_closes_at: i64,
        voting_closes_at: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(betting_closes_at > now && voting_closes_at > betting_closes_at, MarketError::InvalidDeadlines);
        require!(judges.iter().all(|judge| *judge != Pubkey::default()), MarketError::InvalidJudges);
        require!(judges[0] != judges[1] && judges[0] != judges[2] && judges[1] != judges[2], MarketError::InvalidJudges);
        let market = &mut ctx.accounts.market;
        market.creator = ctx.accounts.creator.key();
        market.question_hash = question_hash;
        market.judges = judges;
        market.accepted = [false; 3];
        market.betting_closes_at = betting_closes_at;
        market.voting_closes_at = voting_closes_at;
        market.open = false;
        Ok(())
    }

    /// Judges accept individually before the market can open.
    pub fn accept_judge(ctx: Context<AcceptJudge>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(!market.open, MarketError::AlreadyOpen);
        require!(Clock::get()?.unix_timestamp < market.betting_closes_at, MarketError::DeadlinePassed);
        let judge = ctx.accounts.judge.key();
        let index = market.judges.iter().position(|key| *key == judge).ok_or(MarketError::NotJudge)?;
        require!(!market.accepted[index], MarketError::AlreadyAccepted);
        market.accepted[index] = true;
        Ok(())
    }

    pub fn open_market(ctx: Context<OpenMarket>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(!market.open, MarketError::AlreadyOpen);
        require!(Clock::get()?.unix_timestamp < market.betting_closes_at, MarketError::DeadlinePassed);
        require!(market.accepted.iter().all(|accepted| *accepted), MarketError::JudgesNotReady);
        market.open = true;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct CreateDraft<'info> {
    #[account(init, payer = creator, space = 8 + Market::SPACE)]
    pub market: Account<'info, Market>,
    #[account(mut)]
    pub creator: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AcceptJudge<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,
    pub judge: Signer<'info>,
}

#[derive(Accounts)]
pub struct OpenMarket<'info> {
    #[account(mut, has_one = creator)]
    pub market: Account<'info, Market>,
    pub creator: Signer<'info>,
}

#[account]
pub struct Market {
    pub creator: Pubkey,
    pub question_hash: [u8; 32],
    pub judges: [Pubkey; 3],
    pub accepted: [bool; 3],
    pub betting_closes_at: i64,
    pub voting_closes_at: i64,
    pub open: bool,
}

impl Market {
    pub const SPACE: usize = 32 + 32 + 3 * 32 + 3 + 8 + 8 + 1;
}

#[error_code]
pub enum MarketError {
    #[msg("Deadlines must be ordered and in the future")]
    InvalidDeadlines,
    #[msg("Three distinct nonzero judges are required")]
    InvalidJudges,
    #[msg("The market is already open")]
    AlreadyOpen,
    #[msg("The betting deadline has passed")]
    DeadlinePassed,
    #[msg("Signer is not a selected judge")]
    NotJudge,
    #[msg("Judge already accepted")]
    AlreadyAccepted,
    #[msg("All judges must accept")]
    JudgesNotReady,
}
