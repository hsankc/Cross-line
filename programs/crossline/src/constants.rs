use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";

#[constant]
pub const CAMERA_SEED: &[u8] = b"camera";

#[constant]
pub const ROUND_SEED: &[u8] = b"round";

#[constant]
pub const BET_SEED: &[u8] = b"bet";

#[constant]
pub const ALLOWANCE_SEED: &[u8] = b"allowance";

/// Smallest stake accepted in one instruction: 0.001 SOL.
#[constant]
pub const MIN_BET_LAMPORTS: u64 = 1_000_000;

/// Fee cap: 10%.
#[constant]
pub const MAX_FEE_BPS: u16 = 1_000;

pub const BPS_DENOMINATOR: u128 = 10_000;

/// Camera ids are short labels such as "la-i10-baton-rouge".
pub const MAX_CAMERA_LEN: usize = 32;

/// Longest challenge window the admin may set: one day.
pub const MAX_CHALLENGE_SECS: i64 = 86_400;

/// Longest an agent allowance may run: 30 days.
pub const MAX_ALLOWANCE_SECS: i64 = 30 * 86_400;
