use anchor_lang::prelude::*;

use crate::{constants::BPS_DENOMINATOR, error::CrosslineError};

/// Global settings. `oracle` opens and settles rounds; `admin` approves
/// cameras and can void a round while it is open or during the challenge
/// window after settlement. The fee is split between the camera host
/// (`host_share_bps` of it) and the treasury.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub oracle: Pubkey,
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub host_share_bps: u16,
    pub challenge_secs: i64,
    pub round_count: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum CameraStatus {
    Pending,
    Approved,
    Suspended,
}

/// A camera registered by its host. Only approved cameras can run rounds.
#[account]
#[derive(InitSpace)]
pub struct Camera {
    pub host: Pubkey,
    #[max_len(32)]
    pub name: String,
    /// ISO 3166-1 alpha-2 country code, e.g. b"US".
    pub country: [u8; 2],
    pub status: CameraStatus,
    pub rounds: u64,
    /// Lamports paid to the host from round fees.
    pub earned: u64,
    pub registered_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum Side {
    /// Wins when count < range_lo.
    Under,
    /// Wins when range_lo <= count <= range_hi.
    Range,
    /// Wins when count > range_hi.
    Over,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum RoundStatus {
    Open,
    Settled,
    Void,
}

/// One Under / Range / Over market on the vehicle count of one camera window.
/// Stakes are held as lamports in this account on top of its rent reserve.
/// The account is closed by `close_round` once every bet is paid.
#[account]
#[derive(InitSpace)]
pub struct Round {
    pub id: u64,
    pub camera: Pubkey,
    pub host: Pubkey,
    /// Pays the rent of this account and gets it back on `close_round`.
    pub payer: Pubkey,
    /// sha256 of the stream segment list, committed before betting opens.
    pub clip_hash: [u8; 32],
    pub range_lo: u32,
    pub range_hi: u32,
    pub created_at: i64,
    pub bets_close_at: i64,
    pub window_end_at: i64,
    pub settle_deadline: i64,
    pub status: RoundStatus,
    pub count: u32,
    /// sha256 of the published counting log (detections and crossings).
    pub evidence_hash: [u8; 32],
    pub winning_side: Option<Side>,
    pub pool_under: u64,
    pub pool_range: u64,
    pub pool_over: u64,
    /// Fee owed to host and treasury; set at settlement, paid on close.
    pub fee: u64,
    pub settled_at: i64,
    /// Distinct wallets that bet.
    pub bettors: u32,
    /// Bet accounts not yet paid and closed.
    pub open_bets: u32,
    /// Lamports paid to bettors so far (winnings and refunds).
    pub paid_out: u64,
    pub bump: u8,
}

impl Round {
    pub fn pool_of(&self, side: Side) -> u64 {
        match side {
            Side::Under => self.pool_under,
            Side::Range => self.pool_range,
            Side::Over => self.pool_over,
        }
    }

    pub fn add_to_pool(&mut self, side: Side, amount: u64) -> Result<()> {
        let pool = match side {
            Side::Under => &mut self.pool_under,
            Side::Range => &mut self.pool_range,
            Side::Over => &mut self.pool_over,
        };
        *pool = pool.checked_add(amount).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
        Ok(())
    }

    pub fn total_pool(&self) -> Result<u64> {
        self.pool_under
            .checked_add(self.pool_range)
            .and_then(|sum| sum.checked_add(self.pool_over))
            .ok_or_else(|| error!(CrosslineError::MathOverflow))
    }

    pub fn side_for_count(&self, count: u32) -> Side {
        if count < self.range_lo {
            Side::Under
        } else if count <= self.range_hi {
            Side::Range
        } else {
            Side::Over
        }
    }

    /// Fee if `winning` wins with the current pools. Taken only when there are
    /// both winners and losers, so a one-sided round refunds in full.
    pub fn fee_if(&self, winning: Side, fee_bps: u16) -> Result<u64> {
        let total = self.total_pool()?;
        let winning_pool = self.pool_of(winning);
        if winning_pool == 0 || winning_pool == total {
            return Ok(0);
        }
        bps_of(total, fee_bps)
    }

    /// What a stake of `amount` on `side` would receive if the round settled
    /// now on `side`. `place_bet` checks it against the bettor's `min_payout`.
    pub fn payout_if(&self, side: Side, amount: u64, fee_bps: u16) -> Result<u64> {
        let pool = self.pool_of(side);
        if pool == 0 {
            return Ok(amount);
        }
        let distributable = self
            .total_pool()?
            .checked_sub(self.fee_if(side, fee_bps)?)
            .ok_or_else(|| error!(CrosslineError::MathOverflow))?;
        pro_rata(amount, distributable, pool)
    }

    /// Lamports owed to a bet. Void rounds and rounds nobody won refund the
    /// stake; otherwise winners share (total - fee) pro rata, rounding down.
    pub fn payout(&self, side: Side, amount: u64) -> Result<u64> {
        match self.status {
            RoundStatus::Open => err!(CrosslineError::RoundStillOpen),
            RoundStatus::Void => Ok(amount),
            RoundStatus::Settled => {
                let winning = self.winning_side.ok_or_else(|| error!(CrosslineError::RoundStillOpen))?;
                let winning_pool = self.pool_of(winning);
                if winning_pool == 0 {
                    return Ok(amount);
                }
                if side != winning {
                    return Ok(0);
                }
                let distributable = self
                    .total_pool()?
                    .checked_sub(self.fee)
                    .ok_or_else(|| error!(CrosslineError::MathOverflow))?;
                pro_rata(amount, distributable, winning_pool)
            }
        }
    }

    pub fn challenge_ends_at(&self, challenge_secs: i64) -> Result<i64> {
        self.settled_at
            .checked_add(challenge_secs)
            .ok_or_else(|| error!(CrosslineError::MathOverflow))
    }

    /// Bets can be paid once a round is void, or settled and past the challenge window.
    pub fn payouts_open(&self, now: i64, challenge_secs: i64) -> Result<bool> {
        Ok(match self.status {
            RoundStatus::Open => false,
            RoundStatus::Void => true,
            RoundStatus::Settled => now >= self.challenge_ends_at(challenge_secs)?,
        })
    }
}

/// `amount * numerator / denominator`, rounded down.
pub fn pro_rata(amount: u64, numerator: u64, denominator: u64) -> Result<u64> {
    let value = (amount as u128)
        .checked_mul(numerator as u128)
        .ok_or_else(|| error!(CrosslineError::MathOverflow))?
        / (denominator as u128);
    u64::try_from(value).map_err(|_| error!(CrosslineError::MathOverflow))
}

/// `amount * bps / 10_000`, rounded down.
pub fn bps_of(amount: u64, bps: u16) -> Result<u64> {
    let value = (amount as u128)
        .checked_mul(bps as u128)
        .ok_or_else(|| error!(CrosslineError::MathOverflow))?
        / BPS_DENOMINATOR;
    u64::try_from(value).map_err(|_| error!(CrosslineError::MathOverflow))
}

/// One position per wallet per round. A wallet may add to it on the same side.
/// Closed (rent returned to `owner`) when paid.
#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub round: Pubkey,
    pub owner: Pubkey,
    pub side: Side,
    pub amount: u64,
    pub placed_at: i64,
    /// The owner, or the agent that placed it from the owner's allowance.
    pub placed_by: Pubkey,
    pub bump: u8,
}

/// A budget an owner gives to an agent key. The lamports sit in this account;
/// the agent can only stake them on rounds in the owner's name, within the
/// per-bet cap and before expiry. Winnings always go to the owner.
#[account]
#[derive(InitSpace)]
pub struct Allowance {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub per_bet_cap: u64,
    pub expires_at: i64,
    /// Lamports staked by the agent so far (including bet rent it advanced).
    pub spent: u64,
    pub bets: u32,
    pub bump: u8,
}

#[event]
pub struct CameraRegistered {
    pub camera: Pubkey,
    pub host: Pubkey,
    pub name: String,
    pub country: [u8; 2],
}

#[event]
pub struct CameraStatusChanged {
    pub camera: Pubkey,
    pub status: CameraStatus,
}

#[event]
pub struct ConfigUpdated {
    pub oracle: Pubkey,
    pub treasury: Pubkey,
    pub fee_bps: u16,
    pub host_share_bps: u16,
    pub challenge_secs: i64,
}

#[event]
pub struct RoundCreated {
    pub id: u64,
    pub camera: Pubkey,
    pub clip_hash: [u8; 32],
    pub range_lo: u32,
    pub range_hi: u32,
    pub bets_close_at: i64,
    pub window_end_at: i64,
}

/// Emitted on every stake with the pools after it, so the odds history of a
/// round can be rebuilt from events alone.
#[event]
pub struct BetPlaced {
    pub round_id: u64,
    pub owner: Pubkey,
    pub placed_by: Pubkey,
    pub side: Side,
    pub amount: u64,
    pub position: u64,
    pub pool_under: u64,
    pub pool_range: u64,
    pub pool_over: u64,
    pub at: i64,
}

#[event]
pub struct RoundSettled {
    pub id: u64,
    pub camera: Pubkey,
    pub count: u32,
    pub range_lo: u32,
    pub range_hi: u32,
    pub winning_side: Side,
    pub pool_under: u64,
    pub pool_range: u64,
    pub pool_over: u64,
    pub fee: u64,
    pub evidence_hash: [u8; 32],
}

#[event]
pub struct RoundVoided {
    pub id: u64,
}

#[event]
pub struct BetPaid {
    pub round_id: u64,
    pub owner: Pubkey,
    pub amount: u64,
}

#[event]
pub struct RoundClosed {
    pub id: u64,
    pub host_amount: u64,
    pub treasury_amount: u64,
    pub dust: u64,
}

#[event]
pub struct AllowanceSet {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub per_bet_cap: u64,
    pub expires_at: i64,
    pub balance: u64,
}

#[event]
pub struct AllowanceRevoked {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub returned: u64,
}
