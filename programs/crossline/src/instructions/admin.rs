use anchor_lang::prelude::*;

use crate::{constants::*, error::CrosslineError, state::*};

/// Settings shared by `init_config` and `update_config`.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct ConfigParams {
    pub oracle: Pubkey,
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub host_share_bps: u16,
    pub challenge_secs: i64,
}

fn apply(config: &mut Config, params: ConfigParams) -> Result<()> {
    require!(params.fee_bps <= MAX_FEE_BPS, CrosslineError::FeeTooHigh);
    require!(params.host_share_bps <= 10_000, CrosslineError::HostShareTooHigh);
    require!(
        (0..=MAX_CHALLENGE_SECS).contains(&params.challenge_secs),
        CrosslineError::InvalidChallengeWindow
    );
    config.oracle = params.oracle;
    config.treasury = params.treasury;
    config.fee_bps = params.fee_bps;
    config.host_share_bps = params.host_share_bps;
    config.challenge_secs = params.challenge_secs;
    emit!(ConfigUpdated {
        oracle: params.oracle,
        treasury: params.treasury,
        fee_bps: params.fee_bps,
        host_share_bps: params.host_share_bps,
        challenge_secs: params.challenge_secs,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_config(ctx: Context<InitConfig>, params: ConfigParams) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.admin.key();
    config.round_count = 0;
    config.bump = ctx.bumps.config;
    apply(config, params)
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ CrosslineError::Unauthorized)]
    pub config: Account<'info, Config>,
}

/// Every change is announced with a `ConfigUpdated` event.
pub fn handle_update_config(ctx: Context<UpdateConfig>, params: ConfigParams) -> Result<()> {
    apply(&mut ctx.accounts.config, params)
}
