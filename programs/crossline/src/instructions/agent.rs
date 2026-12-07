use anchor_lang::prelude::*;
use anchor_lang::solana_program::system_program;
use anchor_lang::system_program::{transfer, Transfer};
use anchor_lang::Lamports;

use crate::{constants::*, error::CrosslineError, instructions::bet::{is_new, record_stake}, state::*};

#[derive(Accounts)]
pub struct SetAllowance<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    /// CHECK: any key the owner chooses to act as its agent; it only signs.
    pub agent: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + Allowance::INIT_SPACE,
        seeds = [ALLOWANCE_SEED, owner.key().as_ref(), agent.key().as_ref()],
        bump
    )]
    pub allowance: Account<'info, Allowance>,
    pub system_program: Program<'info, System>,
}

/// Creates or updates an agent's budget and deposits `deposit` lamports into it.
pub fn handle_set_allowance(
    ctx: Context<SetAllowance>,
    per_bet_cap: u64,
    expires_at: i64,
    deposit: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(
        expires_at > now && expires_at <= now.saturating_add(MAX_ALLOWANCE_SECS),
        CrosslineError::InvalidExpiry
    );
    require!(per_bet_cap >= MIN_BET_LAMPORTS, CrosslineError::BetTooSmall);
    let allowance = &mut ctx.accounts.allowance;
    if allowance.owner == Pubkey::default() {
        allowance.owner = ctx.accounts.owner.key();
        allowance.agent = ctx.accounts.agent.key();
        allowance.spent = 0;
        allowance.bets = 0;
        allowance.bump = ctx.bumps.allowance;
    }
    allowance.per_bet_cap = per_bet_cap;
    allowance.expires_at = expires_at;
    if deposit > 0 {
        transfer(
            CpiContext::new(
                system_program::ID,
                Transfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.allowance.to_account_info(),
                },
            ),
            deposit,
        )?;
    }
    let allowance = &ctx.accounts.allowance;
    emit!(AllowanceSet {
        owner: allowance.owner,
        agent: allowance.agent,
        per_bet_cap,
        expires_at,
        balance: spendable(&allowance.to_account_info())?,
    });
    Ok(())
}

/// Lamports above the account's rent reserve.
fn spendable(info: &AccountInfo) -> Result<u64> {
    let rent = Rent::get()?.minimum_balance(info.data_len());
    Ok(info.lamports().saturating_sub(rent))
}

#[derive(Accounts)]
pub struct RevokeAllowance<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    /// CHECK: used only to derive the allowance address.
    pub agent: UncheckedAccount<'info>,
    #[account(
        mut,
        close = owner,
        seeds = [ALLOWANCE_SEED, owner.key().as_ref(), agent.key().as_ref()],
        bump = allowance.bump,
        has_one = owner @ CrosslineError::Unauthorized
    )]
    pub allowance: Account<'info, Allowance>,
}

/// Ends the agent's access and returns the whole balance (and rent) to the owner.
pub fn handle_revoke_allowance(ctx: Context<RevokeAllowance>) -> Result<()> {
    let allowance = &ctx.accounts.allowance;
    emit!(AllowanceRevoked {
        owner: allowance.owner,
        agent: allowance.agent,
        returned: allowance.to_account_info().lamports(),
    });
    Ok(())
}

#[derive(Accounts)]
pub struct PlaceBetFor<'info> {
    /// Signs and fronts the Bet account rent, which the allowance refunds at once.
    #[account(mut)]
    pub agent: Signer<'info>,
    /// CHECK: the allowance owner, in whose name the bet is placed.
    #[account(address = allowance.owner)]
    pub owner: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [ALLOWANCE_SEED, owner.key().as_ref(), agent.key().as_ref()],
        bump = allowance.bump,
        has_one = agent @ CrosslineError::Unauthorized
    )]
    pub allowance: Account<'info, Allowance>,
    #[account(mut, seeds = [ROUND_SEED, &round.id.to_le_bytes()], bump = round.bump)]
    pub round: Account<'info, Round>,
    #[account(
        init_if_needed,
        payer = agent,
        space = 8 + Bet::INIT_SPACE,
        seeds = [BET_SEED, round.key().as_ref(), owner.key().as_ref()],
        bump
    )]
    pub bet: Account<'info, Bet>,
    pub system_program: Program<'info, System>,
}

/// An agent stakes from the owner's allowance. The position belongs to the
/// owner, so winnings and the Bet rent go to the owner, never to the agent.
pub fn handle_place_bet_for(ctx: Context<PlaceBetFor>, side: Side, amount: u64, min_payout: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let allowance_info = ctx.accounts.allowance.to_account_info();
    {
        let allowance = &ctx.accounts.allowance;
        require!(now < allowance.expires_at, CrosslineError::AllowanceExpired);
        require!(amount <= allowance.per_bet_cap, CrosslineError::AboveBetCap);
    }
    // The agent fronted the rent of a new Bet account; the owner's budget refunds it.
    let rent_refund = if is_new(&ctx.accounts.bet) {
        Rent::get()?.minimum_balance(ctx.accounts.bet.to_account_info().data_len())
    } else {
        0
    };
    let cost = amount.checked_add(rent_refund).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    require!(spendable(&allowance_info)? >= cost, CrosslineError::BudgetExhausted);

    let owner = ctx.accounts.owner.key();
    let agent = ctx.accounts.agent.key();
    let round_key = ctx.accounts.round.key();
    record_stake(
        &mut ctx.accounts.round,
        round_key,
        &mut ctx.accounts.bet,
        ctx.bumps.bet,
        owner,
        agent,
        side,
        amount,
        min_payout,
        ctx.accounts.config.fee_bps,
    )?;

    let allowance = &mut ctx.accounts.allowance;
    allowance.spent = allowance.spent.checked_add(cost).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    if rent_refund > 0 {
        allowance.bets = allowance.bets.checked_add(1).ok_or_else(|| error!(CrosslineError::MathOverflow))?;
    }
    allowance.sub_lamports(cost)?;
    ctx.accounts.round.add_lamports(amount)?;
    ctx.accounts.agent.add_lamports(rent_refund)?;
    Ok(())
}
