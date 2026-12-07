// End of a round's life (lead-owned): pay every bet in batches, then close the
// round account. DEMO: devnet test SOL only.
import { AccountRole, fetchEncodedAccounts, type Address } from '@solana/kit';
import {
  CROSSLINE_PROGRAM_ADDRESS, fetchConfig, fetchMaybeRound, findConfigPda, findRoundPda, getBetDecoder, getBetSize,
  getCloseRoundInstructionAsync, getPayoutBatchInstructionAsync, RoundStatus,
} from '@traffic-bet/client';
import { nowSecs, retry, type OperatorClient } from './chain.ts';

const confirmed = { commitment: 'confirmed' } as const;
/** (bet, owner) pairs per `payout_batch` transaction; 8 pairs keep it well under the size limit. */
const BATCH = 8;

/** `unpaid`: some bets are still open after this pass; call again later. */
export type FinishResult = 'not-due' | 'unpaid' | 'gone' | 'paid' | 'closed';

/** Keep a round queued for another finishRound pass. */
export const finishAgain = (result: FinishResult) => result === 'not-due' || result === 'unpaid';

const errorText = (error: unknown) => {
  const { message = '', cause } = error as { message?: string; cause?: { message?: string } };
  return `${message.replace(/\([1-9A-HJ-NP-Za-km-z]{60,90}\)/, '').slice(0, 60)}${cause?.message ? `: ${cause.message.slice(0, 100)}` : ''}`;
};

/** Unpaid bets of a round, as (bet address, owner) pairs. */
export async function betsOf(client: OperatorClient, round: Address) {
  const accounts = await retry(() => client.rpc.getProgramAccounts(CROSSLINE_PROGRAM_ADDRESS, {
    ...confirmed, encoding: 'base64',
    filters: [{ dataSize: BigInt(getBetSize()) }, { memcmp: { offset: 8n, bytes: round, encoding: 'base58' } }],
  }).send());
  return accounts.map(({ pubkey, account }) => ({
    bet: pubkey,
    owner: getBetDecoder().decode(Buffer.from(account.data[0], 'base64')).owner,
  }));
}

/**
 * Pays every bet of `round` straight to the owners' wallets with `payout_batch`
 * (atomic per batch) and, when `close` is set and nothing is left unpaid,
 * closes the round: fee to host and treasury, rent back to the oracle.
 */
export async function finishRound(
  client: OperatorClient, round: Address, log: (line: string) => void, close = true,
): Promise<FinishResult> {
  const state = await retry(() => fetchMaybeRound(client.rpc, round, confirmed));
  if (!state.exists) return 'gone';
  const [configPda] = await findConfigPda();
  const { data: config } = await retry(() => fetchConfig(client.rpc, configPda, confirmed));
  const due = state.data.status === RoundStatus.Void
    || (state.data.status === RoundStatus.Settled && BigInt(nowSecs()) >= state.data.settledAt + config.challengeSecs + 1n);
  if (!due) return 'not-due';
  const id = state.data.id;

  const bets = await betsOf(client, round);
  let failed = 0;
  for (let i = 0; i < bets.length; i += BATCH) {
    const chunk = bets.slice(i, i + BATCH);
    const base = await getPayoutBatchInstructionAsync({ cranker: client.payer, round });
    const ix = {
      ...base,
      accounts: [
        ...base.accounts,
        ...chunk.flatMap(({ bet, owner }) => [
          { address: bet, role: AccountRole.WRITABLE },
          { address: owner, role: AccountRole.WRITABLE },
        ]),
      ],
    };
    try {
      await retry(() => client.sendTransaction([ix]));
    } catch (error) {
      // A batch is all-or-nothing; a bettor who claimed meanwhile makes it fail. Retry next pass.
      failed++;
      log(`round ${id}: payout batch of ${chunk.length} failed (${errorText(error)})`);
    }
  }
  // A send that failed only on confirmation may still have landed: count what is left on chain.
  const left = failed ? (await betsOf(client, round)).length : 0;
  if (bets.length) log(`round ${id}: paid ${bets.length - left}/${bets.length} bet(s) in ${Math.ceil(bets.length / BATCH)} batch(es)`);
  if (left) return 'unpaid';
  if (!close) return 'paid';

  const after = await retry(() => fetchMaybeRound(client.rpc, round, confirmed));
  if (!after.exists) return 'gone';
  if (after.data.openBets > 0) return 'paid';
  await retry(() => getCloseRoundInstructionAsync({
    round, camera: after.data.camera, host: after.data.host, treasury: config.treasury, payer: after.data.payer,
  }).then(ix => client.sendTransaction([ix])));
  log(`round ${id}: closed (fee ${after.data.fee} lamports to host and treasury, rent back to the oracle)`);
  return 'closed';
}

/**
 * Closes finished rounds older than the newest `keep`, so the site can still
 * show recent history from the chain while old rounds return their rent.
 */
export async function closeOldRounds(client: OperatorClient, log: (line: string) => void, keep = 48n, scan = 40n) {
  const [configPda] = await findConfigPda();
  const { data: config } = await retry(() => fetchConfig(client.rpc, configPda, confirmed));
  if (config.roundCount <= keep) return;
  const newestToClose = config.roundCount - keep - 1n;
  const ids = Array.from({ length: Number(scan) }, (_, i) => newestToClose - BigInt(i)).filter(id => id >= 0n);
  const addresses = await Promise.all(ids.map(id => findRoundPda(id)));
  const accounts = await retry(() => fetchEncodedAccounts(client.rpc, addresses, confirmed));
  for (const account of accounts) {
    if (!account.exists) continue;
    await finishRound(client, account.address, log, true).catch(error =>
      log(`close ${account.address.slice(0, 6)}: ${(error as Error).message.slice(0, 100)}`));
  }
}
