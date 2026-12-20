use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("11111111111111111111111111111111"); // placeholder, never deploy

#[program]
pub mod oddex_markets {
    use super::*;

    pub fn create_draft(ctx: Context<CreateDraft>, question_hash: [u8; 32], judges: [Pubkey; 3], appeal_judges: [Pubkey; 3], betting_closes_at: i64, voting_opens_at: i64, voting_closes_at: i64, challenge_closes_at: i64, appeal_closes_at: i64, max_stake: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(betting_closes_at > now && voting_opens_at >= betting_closes_at && voting_closes_at > voting_opens_at && challenge_closes_at > voting_closes_at && appeal_closes_at > challenge_closes_at, MarketError::InvalidDeadlines);
        require!(max_stake > 0, MarketError::InvalidAmount);
        require!(judges.iter().all(|key| *key != Pubkey::default()), MarketError::InvalidJudges);
        require!(judges[0] != judges[1] && judges[0] != judges[2] && judges[1] != judges[2], MarketError::InvalidJudges);
        require!(appeal_judges.iter().all(|key| *key != Pubkey::default() && !judges.contains(key)), MarketError::InvalidJudges);
        require!(appeal_judges[0] != appeal_judges[1] && appeal_judges[0] != appeal_judges[2] && appeal_judges[1] != appeal_judges[2], MarketError::InvalidJudges);
        let market = &mut ctx.accounts.market;
        market.appeal_judges = appeal_judges;
        market.challenge_closes_at = challenge_closes_at;
        market.appeal_closes_at = appeal_closes_at;
        market.creator = ctx.accounts.creator.key();
        market.mint = ctx.accounts.mint.key();
        market.vault = ctx.accounts.vault.key();
        market.vault_bump = ctx.bumps.vault_authority;
        market.question_hash = question_hash;
        market.judges = judges;
        market.betting_closes_at = betting_closes_at;
        market.voting_opens_at = voting_opens_at;
        market.voting_closes_at = voting_closes_at;
        market.max_stake = max_stake;
        Ok(())
    }

    pub fn accept_judge(ctx: Context<AcceptJudge>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(!market.open, MarketError::AlreadyOpen);
        require!(Clock::get()?.unix_timestamp < market.betting_closes_at, MarketError::DeadlinePassed);
        let index = market.judges.iter().position(|key| *key == ctx.accounts.judge.key()).ok_or(MarketError::NotJudge)?;
        require!(!market.accepted[index], MarketError::AlreadyAccepted);
        market.accepted[index] = true;
        Ok(())
    }

    pub fn accept_appeal_judge(ctx: Context<AcceptJudge>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(!market.open && Clock::get()?.unix_timestamp < market.betting_closes_at, MarketError::DeadlinePassed);
        let index = market.appeal_judges.iter().position(|key| *key == ctx.accounts.judge.key()).ok_or(MarketError::NotJudge)?;
        require!(!market.appeal_accepted[index], MarketError::AlreadyAccepted);
        market.appeal_accepted[index] = true;
        Ok(())
    }

    pub fn open_market(ctx: Context<OpenMarket>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(!market.open, MarketError::AlreadyOpen);
        require!(Clock::get()?.unix_timestamp < market.betting_closes_at, MarketError::DeadlinePassed);
        require!(market.accepted.iter().chain(market.appeal_accepted.iter()).all(|accepted| *accepted), MarketError::JudgesNotReady);
        market.open = true;
        Ok(())
    }

    pub fn place_bet(ctx: Context<PlaceBet>, outcome: u8, amount: u64) -> Result<()> {
        require!(outcome < 2 && amount > 0, MarketError::InvalidAmount);
        let market = &mut ctx.accounts.market;
        require!(market.open && Clock::get()?.unix_timestamp < market.betting_closes_at, MarketError::BettingClosed);
        require!(!market.judges.contains(&ctx.accounts.bettor.key()) && !market.appeal_judges.contains(&ctx.accounts.bettor.key()), MarketError::JudgeCannotBet);
        let position = &mut ctx.accounts.position;
        let previous = position.stakes[0].checked_add(position.stakes[1]).ok_or(MarketError::Overflow)?;
        require!(previous.checked_add(amount).ok_or(MarketError::Overflow)? <= market.max_stake, MarketError::StakeLimit);
        position.stakes[outcome as usize] = position.stakes[outcome as usize].checked_add(amount).ok_or(MarketError::Overflow)?;
        market.pools[outcome as usize] = market.pools[outcome as usize].checked_add(amount).ok_or(MarketError::Overflow)?;
        market.pools[0].checked_add(market.pools[1]).ok_or(MarketError::Overflow)?;
        token::transfer(CpiContext::new(ctx.accounts.token_program.to_account_info(), Transfer {
            from: ctx.accounts.source.to_account_info(), to: ctx.accounts.vault.to_account_info(), authority: ctx.accounts.bettor.to_account_info(),
        }), amount)?;
        Ok(())
    }

    // Vote codes: 1 YES, 2 NO, 3 INVALID. A vote is final once submitted.
    pub fn vote(ctx: Context<AcceptJudge>, choice: u8) -> Result<()> {
        require!((1..=3).contains(&choice), MarketError::InvalidVote);
        let market = &mut ctx.accounts.market;
        let now = Clock::get()?.unix_timestamp;
        require!(market.open && now >= market.voting_opens_at && now < market.voting_closes_at && market.result == 0, MarketError::VotingClosed);
        let index = market.judges.iter().position(|key| *key == ctx.accounts.judge.key()).ok_or(MarketError::NotJudge)?;
        require!(market.votes[index] == 0, MarketError::AlreadyVoted);
        market.votes[index] = choice;
        Ok(())
    }

    // Proposal is permissionless after the initial voting window.
    pub fn propose(ctx: Context<Finalize>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        let now = Clock::get()?.unix_timestamp;
        require!(market.open && market.proposed == 0 && now >= market.voting_closes_at && now < market.challenge_closes_at, MarketError::VotingClosed);
        let challenge_duration = market.challenge_closes_at.checked_sub(market.voting_closes_at).ok_or(MarketError::Overflow)?;
        let appeal_duration = market.appeal_closes_at.checked_sub(market.challenge_closes_at).ok_or(MarketError::Overflow)?;
        market.challenge_closes_at = now.checked_add(challenge_duration).ok_or(MarketError::Overflow)?;
        market.appeal_closes_at = market.challenge_closes_at.checked_add(appeal_duration).ok_or(MarketError::Overflow)?;
        market.proposed = resolve_result(market.votes, market.pools);
        Ok(())
    }

    // A participant may challenge during the fixed window, even if proposal was delayed.
    pub fn challenge(ctx: Context<Challenge>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        let now = Clock::get()?.unix_timestamp;
        require!(market.proposed != 0 && !market.challenged && now < market.challenge_closes_at, MarketError::ChallengeClosed);
        require!(ctx.accounts.position.stakes[0] > 0 || ctx.accounts.position.stakes[1] > 0, MarketError::NotParticipant);
        market.challenged = true;
        Ok(())
    }

    pub fn appeal_vote(ctx: Context<AcceptJudge>, choice: u8) -> Result<()> {
        require!((1..=3).contains(&choice), MarketError::InvalidVote);
        let market = &mut ctx.accounts.market;
        let now = Clock::get()?.unix_timestamp;
        require!(market.challenged && market.result == 0 && now >= market.challenge_closes_at && now < market.appeal_closes_at, MarketError::VotingClosed);
        let index = market.appeal_judges.iter().position(|key| *key == ctx.accounts.judge.key()).ok_or(MarketError::NotJudge)?;
        require!(market.appeal_votes[index] == 0, MarketError::AlreadyVoted);
        market.appeal_votes[index] = choice;
        Ok(())
    }

    pub fn finalize(ctx: Context<Finalize>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        let now = Clock::get()?.unix_timestamp;
        require!(market.open && market.result == 0 && now >= market.challenge_closes_at, MarketError::VotingClosed);
        if market.proposed == 0 {
            market.result = 3;
        } else if market.challenged {
            require!(now >= market.appeal_closes_at, MarketError::VotingClosed);
            market.result = resolve_result(market.appeal_votes, market.pools);
        } else {
            market.result = market.proposed;
        }
        Ok(())
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let market = &mut ctx.accounts.market;
        let position = &mut ctx.accounts.position;
        require!(market.result != 0 && !position.claimed, MarketError::NotClaimable);
        let total = market.pools[0].checked_add(market.pools[1]).ok_or(MarketError::Overflow)?;
        let amount = if market.result == 3 {
            position.stakes[0].checked_add(position.stakes[1]).ok_or(MarketError::Overflow)?
        } else {
            let i = (market.result - 1) as usize;
            let stake = position.stakes[i];
            let claimed_stake = market.winning_stake_claimed.checked_add(stake).ok_or(MarketError::Overflow)?;
            require!(claimed_stake <= market.pools[i], MarketError::Overflow);
            let payout = calculate_claim(stake, total, market.pools[i], market.winning_stake_claimed, market.winnings_paid).ok_or(MarketError::Overflow)?;
            market.winning_stake_claimed = claimed_stake;
            market.winnings_paid = market.winnings_paid.checked_add(payout).ok_or(MarketError::Overflow)?;
            payout
        };
        position.claimed = true;
        let market_key = market.key();
        let seeds: &[&[u8]] = &[b"vault-authority", market_key.as_ref(), &[market.vault_bump]];
        token::transfer(CpiContext::new_with_signer(ctx.accounts.token_program.to_account_info(), Transfer {
            from: ctx.accounts.vault.to_account_info(), to: ctx.accounts.destination.to_account_info(), authority: ctx.accounts.vault_authority.to_account_info(),
        }, &[seeds]), amount)?;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct CreateDraft<'info> {
    #[account(init, payer = creator, space = 8 + Market::SPACE)]
    pub market: Account<'info, Market>,
    #[account(mut)] pub creator: Signer<'info>,
    #[account(constraint = mint.freeze_authority.is_none() @ MarketError::UnsafeMint, constraint = mint.mint_authority.is_none() @ MarketError::UnsafeMint)]
    pub mint: Account<'info, Mint>,
    /// CHECK: PDA signs only token transfers from the market vault.
    #[account(seeds = [b"vault-authority", market.key().as_ref()], bump)]
    pub vault_authority: UncheckedAccount<'info>,
    #[account(init, payer = creator, seeds = [b"vault", market.key().as_ref()], bump, token::mint = mint, token::authority = vault_authority)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}
#[derive(Accounts)]
pub struct AcceptJudge<'info> { #[account(mut)] pub market: Account<'info, Market>, pub judge: Signer<'info> }
#[derive(Accounts)]
pub struct OpenMarket<'info> { #[account(mut, has_one = creator)] pub market: Account<'info, Market>, pub creator: Signer<'info> }
#[derive(Accounts)]
pub struct Finalize<'info> { #[account(mut)] pub market: Account<'info, Market> }
#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut, has_one = vault)] pub market: Account<'info, Market>,
    #[account(init_if_needed, payer = bettor, space = 8 + 16 + 1, seeds = [b"position", market.key().as_ref(), bettor.key().as_ref()], bump)]
    pub position: Account<'info, Position>,
    #[account(mut)] pub bettor: Signer<'info>,
    #[account(mut, constraint = source.owner == bettor.key(), constraint = source.mint == market.mint)] pub source: Account<'info, TokenAccount>,
    #[account(mut)] pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct Challenge<'info> {
    #[account(mut)] pub market: Account<'info, Market>,
    #[account(seeds = [b"position", market.key().as_ref(), participant.key().as_ref()], bump)] pub position: Account<'info, Position>,
    pub participant: Signer<'info>,
}
#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut, has_one = vault)] pub market: Account<'info, Market>,
    #[account(mut, seeds = [b"position", market.key().as_ref(), owner.key().as_ref()], bump)] pub position: Account<'info, Position>,
    /// CHECK: The position PDA and token account owner bind this key to the payout beneficiary.
    pub owner: UncheckedAccount<'info>,
    #[account(mut, constraint = destination.owner == owner.key(), constraint = destination.mint == market.mint)] pub destination: Account<'info, TokenAccount>,
    #[account(mut)] pub vault: Account<'info, TokenAccount>,
    /// CHECK: PDA is verified against the market and signs the token transfer.
    #[account(seeds = [b"vault-authority", market.key().as_ref()], bump = market.vault_bump)] pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}
#[account]
pub struct Position { pub stakes: [u64; 2], pub claimed: bool }
#[account]
pub struct Market {
    pub creator: Pubkey, pub mint: Pubkey, pub vault: Pubkey, pub vault_bump: u8,
    pub question_hash: [u8; 32], pub judges: [Pubkey; 3], pub accepted: [bool; 3], pub votes: [u8; 3],
    pub appeal_judges: [Pubkey; 3], pub appeal_accepted: [bool; 3], pub appeal_votes: [u8; 3],
    pub betting_closes_at: i64, pub voting_opens_at: i64, pub voting_closes_at: i64, pub challenge_closes_at: i64, pub appeal_closes_at: i64, pub max_stake: u64,
    pub pools: [u64; 2], pub winning_stake_claimed: u64, pub winnings_paid: u64, pub open: bool, pub result: u8, pub proposed: u8, pub challenged: bool,
}
impl Market { pub const SPACE: usize = 32*3 + 1 + 32 + 32*6 + 3*4 + 8*6 + 16 + 16 + 1 + 1 + 1 + 1; }
#[error_code]
pub enum MarketError {
    InvalidDeadlines, InvalidAmount, InvalidJudges, AlreadyOpen, DeadlinePassed, NotJudge,
    AlreadyAccepted, JudgesNotReady, BettingClosed, JudgeCannotBet, Overflow, StakeLimit,
    InvalidVote, VotingClosed, AlreadyVoted, NotClaimable, UnsafeMint, ChallengeClosed, NotParticipant,
}

// Pure functions are shared by the instructions and the arithmetic unit tests.
fn resolve_result(votes: [u8; 3], pools: [u64; 2]) -> u8 {
    let majority = (1..=3).find(|candidate| votes.iter().filter(|vote| *vote == candidate).count() >= 2).unwrap_or(3);
    if majority == 3 || pools[0] == 0 || pools[1] == 0 { 3 } else { majority }
}

fn calculate_payout(stake: u64, total: u64, winning: u64) -> Option<u64> {
    if winning == 0 || winning > total || stake > winning { return None; }
    u64::try_from((stake as u128).checked_mul(total as u128)? / winning as u128).ok()
}

fn calculate_claim(stake: u64, total: u64, winning: u64, claimed: u64, paid: u64) -> Option<u64> {
    let new_claimed = claimed.checked_add(stake)?;
    if new_claimed > winning || paid > total { return None; }
    if stake > 0 && new_claimed == winning {
        total.checked_sub(paid)
    } else {
        calculate_payout(stake, total, winning)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn voting_requires_a_majority_and_both_pools() {
        assert_eq!(resolve_result([1, 1, 2], [200, 100]), 1);
        assert_eq!(resolve_result([1, 2, 2], [200, 100]), 2);
        assert_eq!(resolve_result([1, 2, 3], [200, 100]), 3);
        assert_eq!(resolve_result([1, 1, 0], [200, 0]), 3);
        assert_eq!(resolve_result([3, 3, 1], [200, 100]), 3);
    }

    #[test]
    fn last_winner_receives_remainder_without_overpaying() {
        assert_eq!(calculate_claim(1, 10, 3, 0, 0), Some(3));
        assert_eq!(calculate_claim(1, 10, 3, 1, 3), Some(3));
        assert_eq!(calculate_claim(1, 10, 3, 2, 6), Some(4));
        assert_eq!(calculate_claim(0, 10, 3, 3, 10), Some(0));
        assert_eq!(calculate_claim(2, 10, 3, 2, 6), None);
        assert_eq!(calculate_claim(1, 10, 3, 2, 11), None);
    }

    #[test]
    fn payout_is_proportional_and_checked() {
        assert_eq!(calculate_payout(100, 300, 200), Some(150));
        assert_eq!(calculate_payout(75, 300, 100), Some(225));
        assert_eq!(calculate_payout(1, 10, 3), Some(3));
        assert_eq!(calculate_payout(1, 10, 0), None);
        assert_eq!(calculate_payout(11, 10, 10), None);
        assert_eq!(calculate_payout(u64::MAX, u64::MAX, u64::MAX), Some(u64::MAX));
    }
}
