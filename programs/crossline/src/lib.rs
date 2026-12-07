pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("B6hniv7UgqUtVRVRqrm1dsp6ZRrohoVdGg1z9BUPDKo5");

/// Crossline: Under / Range / Over markets on the number of vehicles that cross
/// a line on a live traffic camera. A vision oracle settles each round with a
/// hash of its public evidence; the program holds the stakes and pays winners.
/// DEMO: runs on devnet with test SOL only.
#[program]
pub mod crossline {
    use super::*;

    // Admin and cameras

    pub fn init_config(ctx: Context<InitConfig>, params: ConfigParams) -> Result<()> {
        instructions::admin::handle_init_config(ctx, params)
    }

    pub fn update_config(ctx: Context<UpdateConfig>, params: ConfigParams) -> Result<()> {
        instructions::admin::handle_update_config(ctx, params)
    }

    pub fn register_camera(ctx: Context<RegisterCamera>, name: String, country: [u8; 2]) -> Result<()> {
        instructions::camera::handle_register_camera(ctx, name, country)
    }

    pub fn set_camera_status(ctx: Context<SetCameraStatus>, status: CameraStatus) -> Result<()> {
        instructions::camera::handle_set_camera_status(ctx, status)
    }

    // Round lifecycle: create -> bets -> settle -> payout_batch -> close

    pub fn create_round(
        ctx: Context<CreateRound>,
        clip_hash: [u8; 32],
        range_lo: u32,
        range_hi: u32,
        bets_close_at: i64,
        window_end_at: i64,
        settle_deadline: i64,
    ) -> Result<()> {
        instructions::round::handle_create_round(
            ctx,
            clip_hash,
            range_lo,
            range_hi,
            bets_close_at,
            window_end_at,
            settle_deadline,
        )
    }

    pub fn place_bet(ctx: Context<PlaceBet>, side: Side, amount: u64, min_payout: u64) -> Result<()> {
        instructions::bet::handle_place_bet(ctx, side, amount, min_payout)
    }

    pub fn settle_round(ctx: Context<SettleRound>, count: u32, evidence_hash: [u8; 32]) -> Result<()> {
        instructions::round::handle_settle_round(ctx, count, evidence_hash)
    }

    pub fn void_round(ctx: Context<VoidRound>) -> Result<()> {
        instructions::round::handle_void_round(ctx)
    }

    pub fn expire_round(ctx: Context<ExpireRound>) -> Result<()> {
        instructions::round::handle_expire_round(ctx)
    }

    pub fn payout_batch<'info>(ctx: Context<'info, PayoutBatch<'info>>) -> Result<()> {
        instructions::bet::handle_payout_batch(ctx)
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::bet::handle_claim(ctx)
    }

    pub fn close_round(ctx: Context<CloseRound>) -> Result<()> {
        instructions::round::handle_close_round(ctx)
    }

    // Agents

    pub fn set_allowance(ctx: Context<SetAllowance>, per_bet_cap: u64, expires_at: i64, deposit: u64) -> Result<()> {
        instructions::agent::handle_set_allowance(ctx, per_bet_cap, expires_at, deposit)
    }

    pub fn revoke_allowance(ctx: Context<RevokeAllowance>) -> Result<()> {
        instructions::agent::handle_revoke_allowance(ctx)
    }

    pub fn place_bet_for(ctx: Context<PlaceBetFor>, side: Side, amount: u64, min_payout: u64) -> Result<()> {
        instructions::agent::handle_place_bet_for(ctx, side, amount, min_payout)
    }
}
