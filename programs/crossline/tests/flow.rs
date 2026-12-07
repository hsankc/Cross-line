//! DEMO integration tests. All transactions and test SOL stay inside LiteSVM.

use anchor_lang::{
    prelude::{Clock, Pubkey},
    solana_program::{
        instruction::{AccountMeta, Instruction},
        system_program,
    },
    AccountDeserialize, InstructionData, Space, ToAccountMetas,
};
use crossline::{
    accounts as acc, instruction as ix, Allowance, Bet, Camera, CameraStatus, Config, ConfigParams,
    Round, RoundStatus, Side, ALLOWANCE_SEED, BET_SEED, CAMERA_SEED, CONFIG_SEED, MIN_BET_LAMPORTS,
    ROUND_SEED,
};
use litesvm::{
    types::{FailedTransactionMetadata, TransactionResult},
    LiteSVM,
};
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

const SOL: u64 = 1_000_000_000;
const FEE_BPS: u16 = 200;
const HOST_SHARE_BPS: u16 = 3_333;
const CHALLENGE: i64 = 60;
const T0: i64 = 1_000;
const CLOSE: i64 = T0 + 100;
const END: i64 = T0 + 200;
const DEADLINE: i64 = T0 + 500;
const CAMERA_NAME: &str = "tokyo-shibuya-01";
const CLIP_HASH: [u8; 32] = [7; 32];
const EVIDENCE_HASH: [u8; 32] = [9; 32];

fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], &crossline::ID).0
}

fn camera_pda(host: &Pubkey, name: &str) -> Pubkey {
    Pubkey::find_program_address(
        &[CAMERA_SEED, host.as_ref(), name.as_bytes()],
        &crossline::ID,
    )
    .0
}

fn round_pda(id: u64) -> Pubkey {
    Pubkey::find_program_address(&[ROUND_SEED, &id.to_le_bytes()], &crossline::ID).0
}

fn bet_pda(round: &Pubkey, owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[BET_SEED, round.as_ref(), owner.as_ref()], &crossline::ID).0
}

fn allowance_pda(owner: &Pubkey, agent: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[ALLOWANCE_SEED, owner.as_ref(), agent.as_ref()],
        &crossline::ID,
    )
    .0
}

fn assert_error<T: std::fmt::Debug>(result: Result<T, FailedTransactionMetadata>, name: &str) {
    let error = result.expect_err("expected transaction to fail");
    let logs = error.meta.logs.join("\n");
    assert!(
        logs.contains(&format!("Error Code: {name}.")),
        "expected {name}, got {:?}\n{logs}",
        error.err
    );
}

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    oracle: Keypair,
    host: Keypair,
    camera: Pubkey,
    treasury: Pubkey,
}

impl Env {
    fn unconfigured() -> Self {
        let mut svm = LiteSVM::new();
        let bytes = include_bytes!(concat!(
            env!("CARGO_TARGET_TMPDIR"),
            "/../deploy/crossline.so"
        ));
        svm.add_program(crossline::ID, bytes).unwrap();
        let (admin, oracle, host, treasury) = (
            Keypair::new(),
            Keypair::new(),
            Keypair::new(),
            Pubkey::new_unique(),
        );
        for signer in [&admin, &oracle, &host] {
            svm.airdrop(&signer.pubkey(), 10 * SOL).unwrap();
        }
        svm.airdrop(&treasury, SOL).unwrap();
        let camera = camera_pda(&host.pubkey(), CAMERA_NAME);
        let mut env = Self {
            svm,
            admin,
            oracle,
            host,
            camera,
            treasury,
        };
        env.set_time(T0);
        env
    }

    fn new() -> Self {
        let mut env = Self::unconfigured();
        env.init_config(env.config_params()).unwrap();
        let host = env.host.insecure_clone();
        let admin = env.admin.insecure_clone();
        env.register_camera(&host, CAMERA_NAME, *b"JP").unwrap();
        env.set_camera_status(&admin, env.camera, CameraStatus::Approved)
            .unwrap();
        env
    }

    fn config_params(&self) -> ConfigParams {
        ConfigParams {
            oracle: self.oracle.pubkey(),
            treasury: self.treasury,
            fee_bps: FEE_BPS,
            host_share_bps: HOST_SHARE_BPS,
            challenge_secs: CHALLENGE,
        }
    }

    fn set_time(&mut self, timestamp: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = timestamp;
        self.svm.set_sysvar(&clock);
    }

    fn user(&mut self) -> Keypair {
        let signer = Keypair::new();
        self.svm.airdrop(&signer.pubkey(), 10 * SOL).unwrap();
        signer
    }

    fn send(
        &mut self,
        signer: &Keypair,
        data: impl InstructionData,
        accounts: impl ToAccountMetas,
    ) -> TransactionResult {
        self.send_with_remaining(signer, data, accounts, &[])
    }

    fn send_with_remaining(
        &mut self,
        signer: &Keypair,
        data: impl InstructionData,
        accounts: impl ToAccountMetas,
        remaining: &[AccountMeta],
    ) -> TransactionResult {
        let mut accounts = accounts.to_account_metas(None);
        accounts.extend_from_slice(remaining);
        let instruction = Instruction {
            program_id: crossline::ID,
            accounts,
            data: data.data(),
        };
        self.svm.expire_blockhash();
        let blockhash = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(&[instruction], Some(&signer.pubkey()), &blockhash);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[signer]).unwrap();
        self.svm.send_transaction(tx)
    }

    fn balance(&self, key: Pubkey) -> u64 {
        self.svm.get_balance(&key).unwrap_or(0)
    }

    fn rent<T: Space>(&self) -> u64 {
        self.svm
            .minimum_balance_for_rent_exemption(8 + T::INIT_SPACE)
    }

    fn account<T: AccountDeserialize>(&self, key: Pubkey) -> T {
        let account = self.svm.get_account(&key).expect("account must exist");
        T::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    fn assert_closed(&self, key: Pubkey) {
        assert!(
            self.svm.get_account(&key).is_none(),
            "account {key} still exists"
        );
    }

    fn round(&self, id: u64) -> Round {
        self.account(round_pda(id))
    }

    fn init_config(&mut self, params: ConfigParams) -> TransactionResult {
        let admin = self.admin.insecure_clone();
        self.send(
            &admin,
            ix::InitConfig { params },
            acc::InitConfig {
                admin: admin.pubkey(),
                config: config_pda(),
                system_program: system_program::ID,
            },
        )
    }

    fn update_config(&mut self, admin: &Keypair, params: ConfigParams) -> TransactionResult {
        self.send(
            admin,
            ix::UpdateConfig { params },
            acc::UpdateConfig {
                admin: admin.pubkey(),
                config: config_pda(),
            },
        )
    }

    fn register_camera(
        &mut self,
        host: &Keypair,
        name: &str,
        country: [u8; 2],
    ) -> TransactionResult {
        self.send(
            host,
            ix::RegisterCamera {
                name: name.to_owned(),
                country,
            },
            acc::RegisterCamera {
                host: host.pubkey(),
                camera: camera_pda(&host.pubkey(), name),
                system_program: system_program::ID,
            },
        )
    }

    fn set_camera_status(
        &mut self,
        admin: &Keypair,
        camera: Pubkey,
        status: CameraStatus,
    ) -> TransactionResult {
        self.send(
            admin,
            ix::SetCameraStatus { status },
            acc::SetCameraStatus {
                admin: admin.pubkey(),
                config: config_pda(),
                camera,
            },
        )
    }

    fn create_round_as(
        &mut self,
        oracle: &Keypair,
        camera: Pubkey,
        (range_lo, range_hi): (u32, u32),
        (bets_close_at, window_end_at, settle_deadline): (i64, i64, i64),
    ) -> Result<u64, FailedTransactionMetadata> {
        let id = self.account::<Config>(config_pda()).round_count;
        self.send(
            oracle,
            ix::CreateRound {
                clip_hash: CLIP_HASH,
                range_lo,
                range_hi,
                bets_close_at,
                window_end_at,
                settle_deadline,
            },
            acc::CreateRound {
                oracle: oracle.pubkey(),
                config: config_pda(),
                camera,
                round: round_pda(id),
                system_program: system_program::ID,
            },
        )?;
        Ok(id)
    }

    fn create_round(&mut self) -> u64 {
        let oracle = self.oracle.insecure_clone();
        self.create_round_as(&oracle, self.camera, (10, 12), (CLOSE, END, DEADLINE))
            .unwrap()
    }

    fn bet(
        &mut self,
        bettor: &Keypair,
        id: u64,
        side: Side,
        amount: u64,
        min_payout: u64,
    ) -> TransactionResult {
        let round = round_pda(id);
        self.send(
            bettor,
            ix::PlaceBet {
                side,
                amount,
                min_payout,
            },
            acc::PlaceBet {
                bettor: bettor.pubkey(),
                config: config_pda(),
                round,
                bet: bet_pda(&round, &bettor.pubkey()),
                system_program: system_program::ID,
            },
        )
    }

    fn settle_as(&mut self, oracle: &Keypair, id: u64, count: u32) -> TransactionResult {
        self.send(
            oracle,
            ix::SettleRound {
                count,
                evidence_hash: EVIDENCE_HASH,
            },
            acc::SettleRound {
                oracle: oracle.pubkey(),
                config: config_pda(),
                round: round_pda(id),
            },
        )
    }

    fn settle(&mut self, id: u64, count: u32) -> TransactionResult {
        self.settle_as(&self.oracle.insecure_clone(), id, count)
    }

    fn void_as(&mut self, admin: &Keypair, id: u64) -> TransactionResult {
        self.send(
            admin,
            ix::VoidRound {},
            acc::VoidRound {
                admin: admin.pubkey(),
                config: config_pda(),
                round: round_pda(id),
            },
        )
    }

    fn expire(&mut self, caller: &Keypair, id: u64) -> TransactionResult {
        self.send(
            caller,
            ix::ExpireRound {},
            acc::ExpireRound {
                round: round_pda(id),
            },
        )
    }

    fn claim(&mut self, owner: &Keypair, id: u64) -> TransactionResult {
        let round = round_pda(id);
        self.send(
            owner,
            ix::Claim {},
            acc::Claim {
                owner: owner.pubkey(),
                config: config_pda(),
                round,
                bet: bet_pda(&round, &owner.pubkey()),
            },
        )
    }

    fn batch(
        &mut self,
        cranker: &Keypair,
        id: u64,
        remaining: &[AccountMeta],
    ) -> TransactionResult {
        self.send_with_remaining(
            cranker,
            ix::PayoutBatch {},
            acc::PayoutBatch {
                cranker: cranker.pubkey(),
                config: config_pda(),
                round: round_pda(id),
            },
            remaining,
        )
    }

    fn close_round(&mut self, cranker: &Keypair, id: u64) -> TransactionResult {
        self.send(
            cranker,
            ix::CloseRound {},
            acc::CloseRound {
                config: config_pda(),
                round: round_pda(id),
                camera: self.camera,
                host: self.host.pubkey(),
                treasury: self.treasury,
                payer: self.oracle.pubkey(),
            },
        )
    }

    fn set_allowance(
        &mut self,
        owner: &Keypair,
        agent: Pubkey,
        per_bet_cap: u64,
        expires_at: i64,
        deposit: u64,
    ) -> TransactionResult {
        self.send(
            owner,
            ix::SetAllowance {
                per_bet_cap,
                expires_at,
                deposit,
            },
            acc::SetAllowance {
                owner: owner.pubkey(),
                agent,
                allowance: allowance_pda(&owner.pubkey(), &agent),
                system_program: system_program::ID,
            },
        )
    }

    fn bet_for(
        &mut self,
        agent: &Keypair,
        owner: Pubkey,
        allowance: Pubkey,
        id: u64,
        amount: u64,
    ) -> TransactionResult {
        let round = round_pda(id);
        self.send(
            agent,
            ix::PlaceBetFor {
                side: Side::Over,
                amount,
                min_payout: 0,
            },
            acc::PlaceBetFor {
                agent: agent.pubkey(),
                owner,
                config: config_pda(),
                allowance,
                round,
                bet: bet_pda(&round, &owner),
                system_program: system_program::ID,
            },
        )
    }

    fn revoke_allowance(&mut self, owner: &Keypair, agent: Pubkey) -> TransactionResult {
        self.send(
            owner,
            ix::RevokeAllowance {},
            acc::RevokeAllowance {
                owner: owner.pubkey(),
                agent,
                allowance: allowance_pda(&owner.pubkey(), &agent),
            },
        )
    }
}

fn payout_pair(id: u64, owner: Pubkey) -> [AccountMeta; 2] {
    [
        AccountMeta::new(bet_pda(&round_pda(id), &owner), false),
        AccountMeta::new(owner, false),
    ]
}

fn prorated_payout(amount: u64, distributable: u64, winning_pool: u64) -> u64 {
    (u128::from(amount) * u128::from(distributable) / u128::from(winning_pool)) as u64
}

#[test]
fn config_validates_params_and_requires_admin_to_update() {
    let mut env = Env::unconfigured();
    let params = env.config_params();
    let invalid = [
        (
            ConfigParams {
                fee_bps: 1_001,
                ..params
            },
            "FeeTooHigh",
        ),
        (
            ConfigParams {
                host_share_bps: 10_001,
                ..params
            },
            "HostShareTooHigh",
        ),
        (
            ConfigParams {
                challenge_secs: -1,
                ..params
            },
            "InvalidChallengeWindow",
        ),
        (
            ConfigParams {
                challenge_secs: 86_401,
                ..params
            },
            "InvalidChallengeWindow",
        ),
    ];
    for (params, error) in invalid {
        assert_error(env.init_config(params), error);
        env.assert_closed(config_pda());
    }
    env.init_config(params).unwrap();

    let admin = env.admin.insecure_clone();
    for (params, error) in invalid {
        assert_error(env.update_config(&admin, params), error);
    }
    let updated = ConfigParams {
        fee_bps: 1_000,
        host_share_bps: 10_000,
        challenge_secs: 0,
        ..params
    };
    let outsider = env.user();
    assert_error(env.update_config(&outsider, updated), "Unauthorized");
    let config: Config = env.account(config_pda());
    assert_eq!(
        (config.fee_bps, config.host_share_bps, config.challenge_secs),
        (FEE_BPS, HOST_SHARE_BPS, CHALLENGE)
    );
    env.update_config(&admin, updated).unwrap();
    let config: Config = env.account(config_pda());
    assert_eq!(
        (config.admin, config.oracle, config.treasury),
        (admin.pubkey(), params.oracle, params.treasury)
    );
    assert_eq!(
        (config.fee_bps, config.host_share_bps, config.challenge_secs),
        (1_000, 10_000, 0)
    );
}

#[test]
fn only_approved_cameras_can_run_rounds() {
    let mut env = Env::new();
    let host = env.user();
    assert_error(env.register_camera(&host, "", *b"TR"), "InvalidCamera");
    assert_error(
        env.register_camera(&host, "bad-country", *b"tr"),
        "InvalidCountry",
    );

    let name = "istanbul-bridge";
    let camera_key = camera_pda(&host.pubkey(), name);
    env.register_camera(&host, name, *b"TR").unwrap();
    let camera: Camera = env.account(camera_key);
    assert_eq!(
        (camera.host, camera.name.as_str(), camera.country),
        (host.pubkey(), name, *b"TR")
    );
    assert_eq!(
        (
            camera.status,
            camera.rounds,
            camera.earned,
            camera.registered_at
        ),
        (CameraStatus::Pending, 0, 0, T0)
    );
    let (oracle, admin) = (env.oracle.insecure_clone(), env.admin.insecure_clone());
    let schedule = (CLOSE, END, DEADLINE);
    assert_error(
        env.create_round_as(&oracle, camera_key, (10, 12), schedule),
        "CameraNotApproved",
    );
    assert_error(
        env.set_camera_status(&host, camera_key, CameraStatus::Approved),
        "Unauthorized",
    );
    assert_eq!(
        env.account::<Camera>(camera_key).status,
        CameraStatus::Pending
    );
    env.set_camera_status(&admin, camera_key, CameraStatus::Approved)
        .unwrap();
    assert_eq!(
        env.create_round_as(&oracle, camera_key, (10, 12), schedule)
            .unwrap(),
        0
    );
    env.set_camera_status(&admin, camera_key, CameraStatus::Suspended)
        .unwrap();
    assert_error(
        env.create_round_as(&oracle, camera_key, (10, 12), schedule),
        "CameraNotApproved",
    );
    let camera: Camera = env.account(camera_key);
    assert_eq!((camera.status, camera.rounds), (CameraStatus::Suspended, 1));
}

#[test]
fn only_oracle_can_create_and_settle_with_valid_ranges_and_times() {
    let mut env = Env::new();
    let outsider = env.user();
    let oracle = env.oracle.insecure_clone();
    let camera = env.camera;
    assert_error(
        env.create_round_as(&outsider, camera, (10, 12), (CLOSE, END, DEADLINE)),
        "Unauthorized",
    );
    assert_error(
        env.create_round_as(&oracle, camera, (12, 10), (CLOSE, END, DEADLINE)),
        "InvalidRange",
    );
    for schedule in [(T0, END, DEADLINE), (END, END, DEADLINE), (CLOSE, END, END)] {
        assert_error(
            env.create_round_as(&oracle, camera, (10, 12), schedule),
            "InvalidSchedule",
        );
    }
    assert_eq!(env.create_round(), 0);
    assert_eq!(env.create_round(), 1);
    let round = env.round(0);
    assert_eq!(
        (round.camera, round.payer, round.clip_hash),
        (camera, oracle.pubkey(), CLIP_HASH)
    );
    assert_eq!(
        (
            round.range_lo,
            round.range_hi,
            round.created_at,
            round.bets_close_at,
            round.window_end_at,
            round.settle_deadline
        ),
        (10, 12, T0, CLOSE, END, DEADLINE)
    );

    env.set_time(END - 1);
    assert_error(env.settle(0, 13), "WindowNotOver");
    env.set_time(END);
    assert_error(env.settle_as(&outsider, 0, 13), "Unauthorized");
    env.settle(0, 13).unwrap();
    assert_error(env.settle(0, 9), "RoundNotOpen");
    let round = env.round(0);
    assert_eq!(
        (
            round.status,
            round.winning_side,
            round.count,
            round.evidence_hash,
            round.settled_at
        ),
        (
            RoundStatus::Settled,
            Some(Side::Over),
            13,
            EVIDENCE_HASH,
            END
        )
    );
}

#[test]
fn range_boundaries_are_inclusive() {
    let mut env = Env::new();
    for (count, expected) in [
        (9, Side::Under),
        (10, Side::Range),
        (12, Side::Range),
        (13, Side::Over),
    ] {
        env.set_time(T0);
        let id = env.create_round();
        env.set_time(END);
        env.settle(id, count).unwrap();
        assert_eq!(env.round(id).winning_side, Some(expected), "count {count}");
    }
}

#[test]
fn betting_enforces_minimum_host_and_time_and_only_tops_up_same_side() {
    let mut env = Env::new();
    let id = env.create_round();
    let round_key = round_pda(id);
    let (bettor, late) = (env.user(), env.user());
    let host = env.host.insecure_clone();
    assert_error(
        env.bet(&bettor, id, Side::Under, MIN_BET_LAMPORTS - 1, 0),
        "BetTooSmall",
    );
    assert_error(env.bet(&host, id, Side::Under, SOL, 0), "HostCannotBet");
    let bet_key = bet_pda(&round_key, &bettor.pubkey());
    env.assert_closed(bet_key);
    env.bet(&bettor, id, Side::Under, MIN_BET_LAMPORTS, 0)
        .unwrap();
    let bet_rent = env.rent::<Bet>();
    assert_eq!(env.balance(bet_key), bet_rent);
    let round = env.round(id);
    assert_eq!(
        (round.pool_under, round.bettors, round.open_bets),
        (MIN_BET_LAMPORTS, 1, 1)
    );

    env.set_time(CLOSE - 1);
    let position = MIN_BET_LAMPORTS + SOL;
    // In a one-sided pool the quote equals the whole position, including the first stake.
    assert_error(
        env.bet(&bettor, id, Side::Under, SOL, position + 1),
        "SlippageExceeded",
    );
    assert_eq!(env.account::<Bet>(bet_key).amount, MIN_BET_LAMPORTS);
    env.bet(&bettor, id, Side::Under, SOL, position).unwrap();
    assert_error(env.bet(&bettor, id, Side::Range, SOL, 0), "SideMismatch");
    env.set_time(CLOSE);
    assert_error(env.bet(&late, id, Side::Over, SOL, 0), "BettingClosed");
    env.set_time(CLOSE + 1);
    assert_error(env.bet(&bettor, id, Side::Under, SOL, 0), "BettingClosed");

    let bet: Bet = env.account(bet_key);
    assert_eq!(
        (
            bet.owner,
            bet.round,
            bet.side,
            bet.amount,
            bet.placed_by,
            bet.placed_at
        ),
        (
            bettor.pubkey(),
            round_key,
            Side::Under,
            position,
            bettor.pubkey(),
            T0
        )
    );
    let round = env.round(id);
    assert_eq!(
        (
            round.pool_under,
            round.pool_range,
            round.pool_over,
            round.bettors,
            round.open_bets
        ),
        (position, 0, 0, 1, 1)
    );
    assert_eq!(env.balance(round_key), env.rent::<Round>() + position);
    assert_eq!(env.balance(bet_key), bet_rent);
    env.assert_closed(bet_pda(&round_key, &late.pubkey()));
}

#[test]
fn stale_slippage_quote_fails_after_a_same_side_bet() {
    let mut env = Env::new();
    let id = env.create_round();
    let (under, over, intervening, quoted) = (env.user(), env.user(), env.user(), env.user());
    env.bet(&under, id, Side::Under, 3 * SOL, 0).unwrap();
    env.bet(&over, id, Side::Over, SOL, 0).unwrap();
    let stake = SOL;
    let mut projected = env.round(id);
    projected.pool_over += stake;
    let min_payout = projected.payout_if(Side::Over, stake, FEE_BPS).unwrap();
    assert_eq!(min_payout, 2_450_000_000);

    env.bet(&intervening, id, Side::Over, 2 * SOL, 0).unwrap();
    let round_key = round_pda(id);
    let balance = env.balance(round_key);
    assert_error(
        env.bet(&quoted, id, Side::Over, stake, min_payout),
        "SlippageExceeded",
    );
    env.assert_closed(bet_pda(&round_key, &quoted.pubkey()));
    assert_eq!(env.balance(round_key), balance);
    let round = env.round(id);
    assert_eq!(
        (round.pool_over, round.bettors, round.open_bets),
        (3 * SOL, 3, 3)
    );
    env.bet(&quoted, id, Side::Over, stake, 0).unwrap();
    let round = env.round(id);
    assert_eq!(
        (round.pool_over, round.bettors, round.open_bets),
        (4 * SOL, 4, 4)
    );
}

#[test]
fn batch_pays_all_three_sides_and_close_distributes_fee_rent_and_dust() {
    let mut env = Env::new();
    let oracle_key = env.oracle.pubkey();
    let oracle_before_create = env.balance(oracle_key);
    let id = env.create_round();
    let round_key = round_pda(id);
    let round_rent = env.rent::<Round>();
    assert_eq!(env.balance(round_key), round_rent);
    assert!(oracle_before_create - env.balance(oracle_key) > round_rent);

    let (first, second, under, over, cranker) =
        (env.user(), env.user(), env.user(), env.user(), env.user());
    let stakes = [SOL, 2 * SOL + 1, SOL + 31, 2 * SOL + 22];
    let bettors = [&first, &second, &under, &over];
    for ((bettor, side), amount) in bettors
        .into_iter()
        .zip([Side::Range, Side::Range, Side::Under, Side::Over])
        .zip(stakes)
    {
        env.bet(bettor, id, side, amount, 0).unwrap();
    }
    let total = stakes.iter().sum::<u64>();
    let winning_pool = stakes[0] + stakes[1];
    let round = env.round(id);
    assert_eq!(
        (round.pool_under, round.pool_range, round.pool_over),
        (stakes[2], winning_pool, stakes[3])
    );
    assert_eq!(env.balance(round_key), round_rent + total);
    env.set_time(END);
    env.settle(id, 11).unwrap();
    let expected_fee = total * 2 / 100;
    let round = env.round(id);
    assert_eq!(
        (round.winning_side, round.fee),
        (Some(Side::Range), expected_fee)
    );

    let owners = bettors.map(|bettor| bettor.pubkey());
    let pairs = owners.map(|owner| payout_pair(id, owner)).concat();
    env.set_time(END + CHALLENGE - 1);
    assert_error(env.close_round(&cranker, id), "ChallengeWindowActive");
    env.set_time(END + CHALLENGE);
    assert_error(env.close_round(&cranker, id), "BetsOutstanding");
    let before = owners.map(|owner| env.balance(owner));
    let distributable = total - expected_fee;
    let expected = [
        prorated_payout(stakes[0], distributable, winning_pool),
        prorated_payout(stakes[1], distributable, winning_pool),
        0,
        0,
    ];
    let bet_rent = env.rent::<Bet>();
    for owner in owners {
        assert_eq!(env.balance(bet_pda(&round_key, &owner)), bet_rent);
    }
    let cranker_before = env.balance(cranker.pubkey());
    let payout_tx_fee = env.batch(&cranker, id, &pairs).unwrap().fee;
    assert_eq!(
        env.balance(cranker.pubkey()),
        cranker_before - payout_tx_fee
    );

    let gains = std::array::from_fn::<_, 4, _>(|i| env.balance(owners[i]) - before[i]);
    assert_eq!(gains, expected.map(|amount| amount + bet_rent));
    for owner in owners {
        env.assert_closed(bet_pda(&round_key, &owner));
    }
    assert_error(env.claim(&first, id), "AccountNotInitialized");
    assert_error(
        env.batch(&cranker, id, &payout_pair(id, first.pubkey())),
        "InvalidBatch",
    );

    let paid = expected.iter().sum::<u64>();
    let dust = distributable - paid;
    assert_eq!(dust, 1, "the fixture must exercise payout rounding");
    let round = env.round(id);
    assert_eq!(
        (round.bettors, round.open_bets, round.paid_out),
        (4, 0, paid)
    );
    assert_eq!(env.balance(round_key), round_rent + expected_fee + dust);

    let host = env.host.pubkey();
    let treasury = env.treasury;
    let (host_before, treasury_before, oracle_before) = (
        env.balance(host),
        env.balance(treasury),
        env.balance(oracle_key),
    );
    let cranker_before = env.balance(cranker.pubkey());
    let close_tx_fee = env.close_round(&cranker, id).unwrap().fee;
    assert_eq!(env.balance(cranker.pubkey()), cranker_before - close_tx_fee);
    let host_gain = env.balance(host) - host_before;
    let treasury_gain = env.balance(treasury) - treasury_before;
    let oracle_gain = env.balance(oracle_key) - oracle_before;
    assert_eq!(host_gain, expected_fee * u64::from(HOST_SHARE_BPS) / 10_000);
    assert_eq!(treasury_gain, expected_fee - host_gain + dust);
    assert_eq!(oracle_gain, round_rent);
    let camera: Camera = env.account(env.camera);
    assert_eq!((camera.earned, camera.rounds), (host_gain, 1));
    env.assert_closed(round_key);
    assert_eq!(
        gains.iter().sum::<u64>() - 4 * bet_rent + host_gain + treasury_gain,
        total
    );
    assert_eq!(
        gains.iter().sum::<u64>() + host_gain + treasury_gain + oracle_gain,
        total + 4 * bet_rent + round_rent
    );
}

#[test]
fn owners_can_claim_winnings_and_losing_bet_rent() {
    let mut env = Env::new();
    let oracle = env.oracle.insecure_clone();
    // Range 21..=21 preserves the old line-20 boundary for Under.
    let id = env
        .create_round_as(&oracle, env.camera, (21, 21), (CLOSE, END, DEADLINE))
        .unwrap();
    let (under, over) = (env.user(), env.user());
    env.bet(&under, id, Side::Under, SOL, 0).unwrap();
    env.bet(&over, id, Side::Over, SOL, 0).unwrap();
    env.set_time(END);
    env.settle(id, 20).unwrap();
    assert_eq!(env.round(id).winning_side, Some(Side::Under));
    env.set_time(END + CHALLENGE);

    let winnings = 2 * SOL - 2 * SOL * 2 / 100;
    for (owner, payout) in [(&under, winnings), (&over, 0)] {
        let before = env.balance(owner.pubkey());
        let fee = env.claim(owner, id).unwrap().fee;
        assert_eq!(
            env.balance(owner.pubkey()) + fee - before,
            payout + env.rent::<Bet>()
        );
        env.assert_closed(bet_pda(&round_pda(id), &owner.pubkey()));
    }
    let round = env.round(id);
    assert_eq!((round.open_bets, round.paid_out), (0, winnings));
}

#[test]
fn invalid_batches_roll_back_all_payouts_and_account_closures() {
    let mut env = Env::new();
    let (id, other_id) = (env.create_round(), env.create_round());
    let (winner, loser, other, cranker) = (env.user(), env.user(), env.user(), env.user());
    env.bet(&winner, id, Side::Over, SOL, 0).unwrap();
    env.bet(&loser, id, Side::Under, SOL, 0).unwrap();
    env.bet(&other, other_id, Side::Over, SOL, 0).unwrap();
    env.set_time(END);
    env.settle(id, 13).unwrap();
    env.set_time(END + CHALLENGE);

    let winner_pair = payout_pair(id, winner.pubkey());
    let loser_pair = payout_pair(id, loser.pubkey());
    let other_pair = payout_pair(other_id, other.pubkey());
    let wrong_owner = [loser_pair[0].clone(), other_pair[1].clone()];
    let bad_batches = [
        (
            [winner_pair.as_slice(), &wrong_owner].concat(),
            "Unauthorized",
        ),
        ([winner_pair.as_slice(), &other_pair].concat(), "WrongRound"),
        (
            [winner_pair.as_slice(), &winner_pair].concat(),
            "InvalidBatch",
        ),
        (
            [winner_pair.as_slice(), &loser_pair[..1]].concat(),
            "InvalidBatch",
        ),
    ];
    let observed = [
        round_pda(id),
        round_pda(other_id),
        winner_pair[0].pubkey,
        loser_pair[0].pubkey,
        other_pair[0].pubkey,
        winner.pubkey(),
        loser.pubkey(),
        other.pubkey(),
    ];
    let before = observed.map(|key| env.svm.get_account(&key).unwrap());
    for (accounts, error) in bad_batches {
        assert_error(env.batch(&cranker, id, &accounts), error);
        // The separate cranker pays the failed transaction fee. Every involved account rolls back.
        let after = observed.map(|key| env.svm.get_account(&key).unwrap());
        assert_eq!(
            after, before,
            "failed batch with {error} changed account state"
        );
        let round = env.round(id);
        assert_eq!((round.open_bets, round.paid_out), (2, 0));
    }

    env.batch(&cranker, id, &[winner_pair, loser_pair].concat())
        .unwrap();
    assert_eq!(env.round(id).open_bets, 0);
    assert_eq!(env.round(other_id).open_bets, 1);
}

#[test]
fn uncontested_and_unwon_rounds_refund_full_stakes_without_fees() {
    for (second_side, count, winner) in [
        (Side::Over, 13, Side::Over),
        (Side::Over, 9, Side::Under),
        (Side::Range, 9, Side::Under),
    ] {
        let mut env = Env::new();
        let id = env.create_round();
        let (first, second, cranker) = (env.user(), env.user(), env.user());
        env.bet(&first, id, Side::Over, SOL, 0).unwrap();
        env.bet(&second, id, second_side, 2 * SOL, 0).unwrap();
        env.set_time(END);
        env.settle(id, count).unwrap();
        let round = env.round(id);
        assert_eq!((round.winning_side, round.fee), (Some(winner), 0));
        env.set_time(END + CHALLENGE);
        let first_before = env.balance(first.pubkey());
        let second_before = env.balance(second.pubkey());
        let bet_rent = env.rent::<Bet>();
        let claim_fee = env.claim(&first, id).unwrap().fee;
        env.batch(&cranker, id, &payout_pair(id, second.pubkey()))
            .unwrap();
        assert_eq!(
            env.balance(first.pubkey()) + claim_fee - first_before,
            SOL + bet_rent
        );
        assert_eq!(
            env.balance(second.pubkey()) - second_before,
            2 * SOL + bet_rent
        );
        let round = env.round(id);
        assert_eq!((round.open_bets, round.paid_out), (0, 3 * SOL));
        assert_eq!(env.balance(round_pda(id)), env.rent::<Round>());
    }
}

#[test]
fn challenge_blocks_claim_and_batch_and_only_admin_can_void_during_it() {
    let mut env = Env::new();
    let id = env.create_round();
    let other_id = env.create_round();
    let (first, second, cranker) = (env.user(), env.user(), env.user());
    let admin = env.admin.insecure_clone();
    env.bet(&first, id, Side::Over, SOL, 0).unwrap();
    env.bet(&second, id, Side::Under, 3 * SOL, 0).unwrap();
    env.bet(&first, other_id, Side::Over, SOL, 0).unwrap();
    env.set_time(END);
    env.settle(id, 13).unwrap();
    env.settle(other_id, 13).unwrap();
    assert!(env.round(id).fee > 0);
    env.set_time(END + CHALLENGE - 1);
    let pairs = [
        payout_pair(id, first.pubkey()),
        payout_pair(id, second.pubkey()),
    ]
    .concat();
    assert_error(env.batch(&cranker, id, &pairs), "ChallengeWindowActive");
    assert_error(env.claim(&first, id), "ChallengeWindowActive");
    assert_error(env.void_as(&cranker, id), "Unauthorized");

    env.void_as(&admin, id).unwrap();
    assert_error(env.void_as(&admin, id), "CannotVoid");
    let round = env.round(id);
    assert_eq!(
        (round.status, round.fee, round.winning_side),
        (RoundStatus::Void, 0, None)
    );
    let (first_before, second_before) = (env.balance(first.pubkey()), env.balance(second.pubkey()));
    env.batch(&cranker, id, &pairs).unwrap();
    let bet_rent = env.rent::<Bet>();
    assert_eq!(env.balance(first.pubkey()) - first_before, SOL + bet_rent);
    assert_eq!(
        env.balance(second.pubkey()) - second_before,
        3 * SOL + bet_rent
    );
    assert_eq!(
        (env.round(id).open_bets, env.round(id).paid_out),
        (0, 4 * SOL)
    );

    env.set_time(END + CHALLENGE);
    assert_error(env.void_as(&admin, other_id), "CannotVoid");
    assert_eq!(env.round(other_id).status, RoundStatus::Settled);
}

#[test]
fn expired_unsettled_round_refunds_in_full_and_can_close_without_fees() {
    let mut env = Env::new();
    let id = env.create_round();
    let (first, second, cranker) = (env.user(), env.user(), env.user());
    env.bet(&first, id, Side::Over, 2 * SOL, 0).unwrap();
    env.bet(&second, id, Side::Under, SOL, 0).unwrap();
    env.set_time(END);
    assert_error(env.claim(&first, id), "ChallengeWindowActive");
    env.set_time(DEADLINE);
    assert_error(env.expire(&cranker, id), "DeadlineNotPassed");
    env.set_time(DEADLINE + 1);
    assert_error(env.settle(id, 9), "SettleDeadlinePassed");
    env.expire(&cranker, id).unwrap();
    let round = env.round(id);
    assert_eq!(
        (round.status, round.fee, round.winning_side),
        (RoundStatus::Void, 0, None)
    );
    assert_error(env.close_round(&cranker, id), "BetsOutstanding");

    for (owner, stake) in [(&first, 2 * SOL), (&second, SOL)] {
        let before = env.balance(owner.pubkey());
        let fee = env.claim(owner, id).unwrap().fee;
        assert_eq!(
            env.balance(owner.pubkey()) + fee - before,
            stake + env.rent::<Bet>()
        );
        env.assert_closed(bet_pda(&round_pda(id), &owner.pubkey()));
    }
    let round = env.round(id);
    assert_eq!((round.open_bets, round.paid_out), (0, 3 * SOL));
    let (host, treasury, oracle) = (env.host.pubkey(), env.treasury, env.oracle.pubkey());
    let (host_before, treasury_before, oracle_before) = (
        env.balance(host),
        env.balance(treasury),
        env.balance(oracle),
    );
    env.close_round(&cranker, id).unwrap();
    assert_eq!(
        (env.balance(host), env.balance(treasury)),
        (host_before, treasury_before)
    );
    assert_eq!(env.balance(oracle) - oracle_before, env.rent::<Round>());
    assert_eq!(env.account::<Camera>(env.camera).earned, 0);
    env.assert_closed(round_pda(id));
}

#[test]
fn agent_budget_enforces_cap_expiry_and_identity_and_pays_only_the_owner() {
    let mut env = Env::new();
    let id = env.create_round();
    let round_key = round_pda(id);
    let (owner, agent, stranger, opponent, cranker) =
        (env.user(), env.user(), env.user(), env.user(), env.user());
    let (owner_key, agent_key) = (owner.pubkey(), agent.pubkey());
    let allowance_key = allowance_pda(&owner_key, &agent_key);
    let bet_key = bet_pda(&round_key, &owner_key);
    let (bet_rent, allowance_rent) = (env.rent::<Bet>(), env.rent::<Allowance>());
    let cap = SOL;
    let expiry = T0 + 30;
    let stake = SOL;
    let deposit = stake + bet_rent + cap - 1;
    let owner_before = env.balance(owner_key);
    let setup_fee = env
        .set_allowance(&owner, agent_key, cap, expiry, deposit)
        .unwrap()
        .fee;
    assert_eq!(
        owner_before - env.balance(owner_key),
        allowance_rent + deposit + setup_fee
    );
    assert_eq!(env.balance(allowance_key), allowance_rent + deposit);
    let allowance: Allowance = env.account(allowance_key);
    assert_eq!(
        (
            allowance.owner,
            allowance.agent,
            allowance.per_bet_cap,
            allowance.expires_at,
            allowance.spent,
            allowance.bets
        ),
        (owner_key, agent_key, cap, expiry, 0, 0)
    );

    // Anchor rejects the real allowance PDA when its seeds include the stranger's signer key.
    assert_error(
        env.bet_for(&stranger, owner_key, allowance_key, id, stake),
        "ConstraintSeeds",
    );
    assert_error(
        env.bet_for(&agent, owner_key, allowance_key, id, cap + 1),
        "AboveBetCap",
    );
    env.assert_closed(bet_key);
    assert_eq!(env.balance(allowance_key), allowance_rent + deposit);

    let (agent_before, owner_before) = (env.balance(agent_key), env.balance(owner_key));
    let bet_tx_fee = env
        .bet_for(&agent, owner_key, allowance_key, id, stake)
        .unwrap()
        .fee;
    assert_eq!(env.balance(agent_key), agent_before - bet_tx_fee);
    assert_eq!(env.balance(owner_key), owner_before);
    assert_eq!(env.balance(bet_key), bet_rent);
    env.assert_closed(bet_pda(&round_key, &agent_key));
    let bet: Bet = env.account(bet_key);
    assert_eq!(
        (bet.owner, bet.placed_by, bet.round, bet.side, bet.amount),
        (owner_key, agent_key, round_key, Side::Over, stake)
    );
    let remaining = allowance_rent + deposit - stake - bet_rent;
    assert_eq!(env.balance(allowance_key), remaining);
    let allowance: Allowance = env.account(allowance_key);
    assert_eq!((allowance.spent, allowance.bets), (stake + bet_rent, 1));
    assert_error(
        env.bet_for(&agent, owner_key, allowance_key, id, cap),
        "BudgetExhausted",
    );
    env.set_time(expiry + 1);
    assert_error(
        env.bet_for(&agent, owner_key, allowance_key, id, MIN_BET_LAMPORTS),
        "AllowanceExpired",
    );
    assert_eq!(env.balance(allowance_key), remaining);
    assert_eq!(env.account::<Bet>(bet_key).amount, stake);

    env.bet(&opponent, id, Side::Under, SOL, 0).unwrap();
    env.set_time(END);
    env.settle(id, 13).unwrap();
    env.set_time(END + CHALLENGE);
    let (owner_before, agent_before) = (env.balance(owner_key), env.balance(agent_key));
    env.batch(&cranker, id, &payout_pair(id, owner_key))
        .unwrap();
    let winnings = 2 * SOL - (2 * SOL * 2 / 100);
    assert_eq!(env.balance(owner_key) - owner_before, winnings + bet_rent);
    assert_eq!(env.balance(agent_key), agent_before);
    env.assert_closed(bet_key);

    let owner_before = env.balance(owner_key);
    let revoke_fee = env.revoke_allowance(&owner, agent_key).unwrap().fee;
    assert_eq!(
        env.balance(owner_key) + revoke_fee - owner_before,
        remaining
    );
    assert_eq!(env.balance(agent_key), agent_before);
    env.assert_closed(allowance_key);
}
