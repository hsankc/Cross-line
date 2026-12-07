use anchor_lang::prelude::*;

#[error_code]
pub enum CrosslineError {
    #[msg("Signer is not allowed to do this")]
    Unauthorized,
    #[msg("Fee is above the 10% cap")]
    FeeTooHigh,
    #[msg("Host share must be at most 100%")]
    HostShareTooHigh,
    #[msg("Challenge window must be between 0 and 86400 seconds")]
    InvalidChallengeWindow,
    #[msg("Camera id must be 1 to 32 bytes")]
    InvalidCamera,
    #[msg("Country must be a two-letter uppercase ISO code")]
    InvalidCountry,
    #[msg("Camera is not approved")]
    CameraNotApproved,
    #[msg("Range must satisfy range_lo <= range_hi")]
    InvalidRange,
    #[msg("Schedule must satisfy now < bets close < window end < settle deadline")]
    InvalidSchedule,
    #[msg("Round is not open")]
    RoundNotOpen,
    #[msg("Betting for this round has closed")]
    BettingClosed,
    #[msg("Stake is below the minimum")]
    BetTooSmall,
    #[msg("Camera hosts cannot bet on their own camera")]
    HostCannotBet,
    #[msg("A wallet can add to its bet only on the same side")]
    SideMismatch,
    #[msg("Payout would be below the minimum you accepted (odds moved)")]
    SlippageExceeded,
    #[msg("Counting window has not ended yet")]
    WindowNotOver,
    #[msg("Settlement deadline has passed")]
    SettleDeadlinePassed,
    #[msg("Settlement deadline has not passed yet")]
    DeadlineNotPassed,
    #[msg("Round can no longer be voided")]
    CannotVoid,
    #[msg("Round is still open")]
    RoundStillOpen,
    #[msg("Payouts open after the challenge window")]
    ChallengeWindowActive,
    #[msg("Every bet must be paid before the round can be closed")]
    BetsOutstanding,
    #[msg("Payout batch must list (bet, owner) pairs")]
    InvalidBatch,
    #[msg("Bet does not belong to this round")]
    WrongRound,
    #[msg("Allowance has expired")]
    AllowanceExpired,
    #[msg("Stake is above the agent's per-bet cap")]
    AboveBetCap,
    #[msg("Allowance budget is too low")]
    BudgetExhausted,
    #[msg("Allowance expiry must be in the future and at most 30 days away")]
    InvalidExpiry,
    #[msg("Arithmetic overflow")]
    MathOverflow,
}
