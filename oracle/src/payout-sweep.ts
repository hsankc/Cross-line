// Pays every unpaid bet of finished rounds (`payout_batch`) and closes the rounds: winners get their
// share, void rounds refund, losing bets close and return their rent. Catch-up tool after downtime.
// Usage: CLUSTER=devnet npm -w oracle run payout:sweep
import { getBase58Decoder, getBase64Encoder, type Address, type Base64EncodedBytes } from '@solana/kit';
import { CROSSLINE_PROGRAM_ADDRESS, getBetDecoder, getBetDiscriminatorBytes, getBetSize } from '@traffic-bet/client';
import { connect } from './chain.ts';
import { finishRound } from './finish.ts';

const client = await connect();
const discriminator = getBase58Decoder().decode(getBetDiscriminatorBytes());
const accounts = await client.rpc.getProgramAccounts(CROSSLINE_PROGRAM_ADDRESS, {
  encoding: 'base64',
  filters: [{ dataSize: BigInt(getBetSize()) }, { memcmp: { offset: 0n, bytes: discriminator as never, encoding: 'base58' } }],
}).send();
const rounds = [...new Set(accounts.map(({ account }) =>
  getBetDecoder().decode(getBase64Encoder().encode(account.data[0] as Base64EncodedBytes)).round))] as Address[];
console.log(`${accounts.length} unpaid bets in ${rounds.length} round(s)`);
for (const round of rounds) {
  const result = await finishRound(client, round, console.log);
  console.log(`${round.slice(0, 6)}…: ${result}`);
}
