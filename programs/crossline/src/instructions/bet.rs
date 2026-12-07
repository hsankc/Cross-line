use anchor_lang::prelude::*;
use anchor_lang::solana_program::system_program;
use anchor_lang::system_program::{transfer, Transfer};
use anchor_lang::Lamports;

use crate::{constants::*, error::CrosslineError, state::*};

/// Adds `amount` on `side` to `owner`'s position in `round`. A new position is
/// created on the first stake; later stakes must be on the same side.
/// `min_payout` (0 = off) is the least the whole position must win if the round
/// settled now on `side`: it rejects the stake when the odds moved against the
/// bettor between quote and execution. The caller moves the lamports.
#[allow(clippy::too_many_arguments)]
pub(crate) fn record_stake(
    round: &mut Round,
    round_key: Pubkey,
    bet: &mut Bet,
    bet_bump: u8,
    owner: Pubkey,
    placed_by: Pubkey,
    side: Side,
    amount: u64,
    min_payout: u64,
    fee_bps: u16,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(round.status == RoundStatus::Open, CrosslineError::RoundNotOpen);
    require!(now < round.bets_close_at, CrosslineError::BettingClosed);
    require!(amount >= MIN_BET_LAMPORTS, CrosslineError::BetTooSmall);
    require!(round.host != owner, CrosslineError::HostCannotBet);

    if is_new(bet) {
        bet.round = round_key;
        bet.owner = owner;
        bet.side = side;
        bet.amount = 0;
        bet.placed_at = now;
        bet.bump = bet_bump;
        round.bettors = round.bettors.checked_add(1).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
        round.open_bets = round.open_bets.checked_add(1).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    } else {
        require!(bet.side == side, CrosslineError::SideMismatch);
    }
    bet.amount = bet.amount.checked_add(amount).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    bet.placed_by = placed_by;
    round.add_to_pool(side, amount)?;

    if min_payout > 0 {
        let projected = round.payout_if(side, bet.amount, fee_bps)?;
        require!(projected >= min_payout, CrosslineError::SlippageExceeded);
    }

    emit!(BetPlaced {
        round_id: round.id,
        owner,
        placed_by,
        side,
        amount,
        position: bet.amount,
        pool_under: round.pool_under,
        pool_range: round.pool_range,
        pool_over: round.pool_over,
        at: now,
    });
    Ok(())
}

/// A freshly created Bet account is all zeroes.
pub(crate) fn is_new(bet: &Bet) -> bool {
    bet.owner == Pubkey::default()
}

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
    #[account(
        init_if_needed,
        payer = bettor,
        space = 8 + Bet::INIT_SPACE,
        seeds = [BET_SEED, round.key().as_ref(), bettor.key().as_ref()],
        bump
    )]
    pub bet: Account<'info, Bet>,
    pub system_program: Program<'info, System>,
}

pub fn handle_place_bet(ctx: Context<PlaceBet>, side: Side, amount: u64, min_payout: u64) -> Result<()> {
    let bettor = ctx.accounts.bettor.key();
    let round_key = ctx.accounts.round.key();
    record_stake(
        &mut ctx.accounts.round,
        round_key,
        &mut ctx.accounts.bet,
        ctx.bumps.bet,
        bettor,
        bettor,
        side,
        amount,
        min_payout,
        ctx.accounts.config.fee_bps,
    )?;
    transfer(
        CpiContext::new(
            system_program::ID,
            Transfer {
                from: ctx.accounts.bettor.to_account_info(),
                to: ctx.accounts.round.to_account_info(),
            },
        ),
        amount,
    )
}

/// Pays one bet from the round's escrow: winnings, a refund, or nothing for a
/// losing bet. The caller closes the Bet account to its owner.
fn pay_bet<'info>(round: &mut Account<'info, Round>, bet: &Bet, owner: &AccountInfo<'info>) -> Result<()> {
    let amount = round.payout(bet.side, bet.amount)?;
    if amount > 0 {
        round.sub_lamports(amount)?;
        owner.add_lamports(amount)?;
    }
    round.open_bets = round.open_bets.checked_sub(1).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    round.paid_out = round.paid_out.checked_add(amount).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    emit!(BetPaid { round_id: round.id, owner: bet.owner, amount });
    Ok(())
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
    #[account(
        mut,
        close = owner,
        seeds = [BET_SEED, round.key().as_ref(), owner.key().as_ref()],
        bump = bet.bump,
        has_one = owner @ CrosslineError::Unauthorized,
        has_one = round @ CrosslineError::WrongRound
    )]
    pub bet: Account<'info, Bet>,
}

/// The bettor collects their own bet (fallback when nobody ran `payout_batch`).
pub fn handle_claim(ctx: Context<Claim>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let round = &mut ctx.accounts.round;
    require!(round.payouts_open(now, ctx.accounts.config.challenge_secs)?, CrosslineError::ChallengeWindowActive);
    let bet: Bet = (*ctx.accounts.bet).clone();
    pay_bet(round, &bet, &ctx.accounts.owner.to_account_info())
}

#[derive(Accounts)]
pub struct PayoutBatch<'info> {
    /// Anyone may send payouts (the oracle does); it pays the transaction fee only.
    pub cranker: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
}

/// Pays many bets of one round in one transaction. `remaining_accounts` holds
/// (bet, owner) pairs, both writable. Each bet's payout and its rent go to its
/// owner and the Bet account is closed. Atomic: if any pair is invalid,
/// nothing is paid.
pub fn handle_payout_batch<'info>(ctx: Context<'info, PayoutBatch<'info>>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let pairs = ctx.remaining_accounts;
    require!(!pairs.is_empty() && pairs.len() % 2 == 0, CrosslineError::InvalidBatch);
    let round = &mut ctx.accounts.round;
    require!(round.payouts_open(now, ctx.accounts.config.challenge_secs)?, CrosslineError::ChallengeWindowActive);
    let round_key = round.key();

    for pair in pairs.chunks_exact(2) {
        let (bet_info, owner_info) = (&pair[0], &pair[1]);
        require!(bet_info.owner == &crate::ID, CrosslineError::InvalidBatch);
        require!(bet_info.is_writable && owner_info.is_writable, CrosslineError::InvalidBatch);
        let bet = {
            let data = bet_info.try_borrow_data()?;
            Bet::try_deserialize(&mut &data[..])?
        };
        require_keys_eq!(bet.round, round_key, CrosslineError::WrongRound);
        require_keys_eq!(bet.owner, *owner_info.key, CrosslineError::Unauthorized);
        pay_bet(round, &bet, owner_info)?;
        close_account(bet_info, owner_info)?;
    }
    Ok(())
}

/// Moves all lamports of a program-owned account to `dest` and frees it.
fn close_account(info: &AccountInfo, dest: &AccountInfo) -> Result<()> {
    require_keys_neq!(*info.key, *dest.key, CrosslineError::InvalidBatch);
    dest.add_lamports(info.lamports())?;
    **info.try_borrow_mut_lamports()? = 0;
    info.assign(&system_program::ID);
    info.resize(0)?;
    Ok(())
}
