use anchor_lang::prelude::*;
use anchor_lang::Lamports;

use crate::{constants::*, error::CrosslineError, state::*};

#[derive(Accounts)]
pub struct CreateRound<'info> {
    #[account(mut)]
    pub oracle: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = oracle @ CrosslineError::Unauthorized)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        constraint = camera.status == CameraStatus::Approved @ CrosslineError::CameraNotApproved
    )]
    pub camera: Account<'info, Camera>,
    #[account(
        init,
        payer = oracle,
        space = 8 + Round::INIT_SPACE,
        seeds = [ROUND_SEED, &config.round_count.to_le_bytes()],
        bump
    )]
    pub round: Account<'info, Round>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_round(
    ctx: Context<CreateRound>,
    clip_hash: [u8; 32],
    range_lo: u32,
    range_hi: u32,
    bets_close_at: i64,
    window_end_at: i64,
    settle_deadline: i64,
) -> Result<()> {
    require!(range_lo <= range_hi, CrosslineError::InvalidRange);
    let now = Clock::get()?.unix_timestamp;
    require!(
        now < bets_close_at && bets_close_at < window_end_at && window_end_at < settle_deadline,
        CrosslineError::InvalidSchedule
    );

    let config = &mut ctx.accounts.config;
    let camera = &mut ctx.accounts.camera;
    camera.rounds = camera.rounds.checked_add(1).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    let round = &mut ctx.accounts.round;
    round.set_inner(Round {
        id: config.round_count,
        camera: camera.key(),
        host: camera.host,
        payer: ctx.accounts.oracle.key(),
        clip_hash,
        range_lo,
        range_hi,
        created_at: now,
        bets_close_at,
        window_end_at,
        settle_deadline,
        status: RoundStatus::Open,
        count: 0,
        evidence_hash: [0; 32],
        winning_side: None,
        pool_under: 0,
        pool_range: 0,
        pool_over: 0,
        fee: 0,
        settled_at: 0,
        bettors: 0,
        open_bets: 0,
        paid_out: 0,
        bump: ctx.bumps.round,
    });
    config.round_count = config.round_count.checked_add(1).ok_or_else(|| error!(CrosslineError::MathOverflow))?;

    emit!(RoundCreated {
        id: round.id,
        camera: round.camera,
        clip_hash,
        range_lo,
        range_hi,
        bets_close_at,
        window_end_at,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct SettleRound<'info> {
    pub oracle: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = oracle @ CrosslineError::Unauthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
}

/// The oracle posts the count and the hash of its public evidence. Payouts
/// open after the challenge window, during which the admin may still void.
pub fn handle_settle_round(ctx: Context<SettleRound>, count: u32, evidence_hash: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let fee_bps = ctx.accounts.config.fee_bps;
    let round = &mut ctx.accounts.round;
    require!(round.status == RoundStatus::Open, CrosslineError::RoundNotOpen);
    require!(now >= round.window_end_at, CrosslineError::WindowNotOver);
    require!(now <= round.settle_deadline, CrosslineError::SettleDeadlinePassed);

    let winning = round.side_for_count(count);
    round.fee = round.fee_if(winning, fee_bps)?;
    round.count = count;
    round.evidence_hash = evidence_hash;
    round.winning_side = Some(winning);
    round.settled_at = now;
    round.status = RoundStatus::Settled;

    emit!(RoundSettled {
        id: round.id,
        camera: round.camera,
        count,
        range_lo: round.range_lo,
        range_hi: round.range_hi,
        winning_side: winning,
        pool_under: round.pool_under,
        pool_range: round.pool_range,
        pool_over: round.pool_over,
        fee: round.fee,
        evidence_hash,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct VoidRound<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ CrosslineError::Unauthorized)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
}

/// Admin escape hatch: void an open round, or a settled round whose evidence
/// was challenged before payouts opened. Everyone is refunded.
pub fn handle_void_round(ctx: Context<VoidRound>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let challenge_secs = ctx.accounts.config.challenge_secs;
    let round = &mut ctx.accounts.round;
    let allowed = match round.status {
        RoundStatus::Open => true,
        RoundStatus::Settled => now < round.challenge_ends_at(challenge_secs)?,
        RoundStatus::Void => false,
    };
    require!(allowed, CrosslineError::CannotVoid);
    void(round);
    Ok(())
}

#[derive(Accounts)]
pub struct ExpireRound<'info> {
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
}

/// Anyone can void a round the oracle failed to settle in time.
pub fn handle_expire_round(ctx: Context<ExpireRound>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let round = &mut ctx.accounts.round;
    require!(round.status == RoundStatus::Open, CrosslineError::RoundNotOpen);
    require!(now > round.settle_deadline, CrosslineError::DeadlineNotPassed);
    void(round);
    Ok(())
}

fn void(round: &mut Round) {
    round.status = RoundStatus::Void;
    round.winning_side = None;
    round.fee = 0;
    emit!(RoundVoided { id: round.id });
}

#[derive(Accounts)]
pub struct CloseRound<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        close = payer,
        seeds = [ROUND_SEED, &round.id.to_le_bytes()],
        bump = round.bump
    )]
    pub round: Account<'info, Round>,
    #[account(mut, address = round.camera)]
    pub camera: Account<'info, Camera>,
    /// CHECK: only receives lamports; must be the round's camera host.
    #[account(mut, address = round.host)]
    pub host: UncheckedAccount<'info>,
    /// CHECK: only receives lamports; must be the configured treasury.
    #[account(mut, address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: only receives lamports; must be whoever paid the round's rent.
    #[account(mut, address = round.payer)]
    pub payer: UncheckedAccount<'info>,
}

/// Final step of a round, callable by anyone once every bet is paid: splits
/// the fee between host and treasury, sends rounding dust to the treasury and
/// returns the account rent to the payer.
pub fn handle_close_round(ctx: Context<CloseRound>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let round = &ctx.accounts.round;
    require!(round.payouts_open(now, config.challenge_secs)?, CrosslineError::ChallengeWindowActive);
    require!(round.open_bets == 0, CrosslineError::BetsOutstanding);

    let fee = if round.status == RoundStatus::Settled { round.fee } else { 0 };
    let host_amount = bps_of(fee, config.host_share_bps)?;
    let treasury_fee = fee.checked_sub(host_amount).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    let info = round.to_account_info();
    let rent = Rent::get()?.minimum_balance(info.data_len());
    let dust = info
        .lamports()
        .checked_sub(rent)
        .and_then(|v| v.checked_sub(fee))
        .ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    let treasury_amount = treasury_fee.checked_add(dust).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    let id = round.id;

    let round = &mut ctx.accounts.round;
    round.sub_lamports(host_amount.checked_add(treasury_amount).ok_or_else(|| error!(CrosslineError::MathOverflow))?)?;
    ctx.accounts.host.add_lamports(host_amount)?;
    ctx.accounts.treasury.add_lamports(treasury_amount)?;
    let camera = &mut ctx.accounts.camera;
    camera.earned = camera.earned.checked_add(host_amount).ok_or_else(|| error!(CrosslineError::MathOverflow))?;

    emit!(RoundClosed { id, host_amount, treasury_amount: treasury_fee, dust });
    Ok(())
}
