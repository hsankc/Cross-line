// Owner side of the agent: give an agent key a capped, expiring budget, or take it back.
// DEMO: devnet, test SOL only.
//
//   npx tsx agent/allowance.ts grant  --owner <keypair.json> --agent <address> --cap 0.02 --budget 0.5 --days 7
//   npx tsx agent/allowance.ts status --owner <keypair.json> --agent <address>
//   npx tsx agent/allowance.ts revoke --owner <keypair.json> --agent <address>
//   npx tsx agent/allowance.ts refill --owner <keypair.json> --agent <address> --min 0.1 --budget 0.2 --reserve 0.1
import { readFileSync } from 'node:fs';
import { address, createClient } from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { signerFromFile } from '@solana/kit-plugin-signer';
import {
  fetchMaybeAllowance, findAllowancePda, getRevokeAllowanceInstructionAsync, getSetAllowanceInstructionAsync,
} from '../client/src/index.ts';

const [command] = process.argv.slice(2);
const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const lamports = (sol: string) => BigInt(Math.round(Number(sol) * 1e9));
function rpcUrl() {
  if (process.env.RPC_URL) return process.env.RPC_URL;
  try {
    const line = readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/).find(l => l.startsWith('RPC_URL='));
    if (line && line.length > 8) return line.slice(8).trim();
  } catch { /* no .env */ }
  return 'https://api.devnet.solana.com';
}

const owner = await createClient()
  .use(signerFromFile(arg('owner', 'keys/agent-owner.json')!))
  .use(solanaRpc({ rpcUrl: rpcUrl(), transactionConfig: { version: 0 } }));
const agentKey = address(arg('agent') ?? (() => { throw new Error('--agent <address> is required'); })());
const [allowancePda] = await findAllowancePda({ owner: owner.payer.address, agent: agentKey });

if (command === 'grant') {
  const days = Number(arg('days', '7'));
  const ix = await getSetAllowanceInstructionAsync({
    owner: owner.payer, agent: agentKey,
    perBetCap: lamports(arg('cap', '0.02')!),
    expiresAt: BigInt(Math.floor(Date.now() / 1000) + Math.round(days * 86_400)),
    deposit: lamports(arg('budget', '0.5')!),
  });
  const sent = await owner.sendTransaction([ix]);
  console.log(`allowance set: tx ${sent.context.signature}`);
} else if (command === 'revoke') {
  const sent = await owner.sendTransaction([await getRevokeAllowanceInstructionAsync({ owner: owner.payer, agent: agentKey })]);
  console.log(`allowance revoked, balance returned to the owner: tx ${sent.context.signature}`);
} else if (command === 'refill') {
  // Keeps a running agent funded from the owner's winnings: when the budget falls below --min, the owner adds
  // --budget, as long as it keeps --reserve for itself. Cap and expiry stay as they are. Runs until stopped.
  const min = lamports(arg('min', '0.1')!);
  const add = lamports(arg('budget', '0.2')!);
  const reserve = lamports(arg('reserve', '0.1')!);
  const every = Number(arg('every', '300')) * 1000;
  const balance = async (who: typeof allowancePda) => (await owner.rpc.getBalance(who, { commitment: 'confirmed' }).send()).value;
  const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
  log(`refill: keeping ${allowancePda} above ${Number(min) / 1e9} SOL from ${owner.payer.address}`);
  for (;;) {
    try {
      const state = await fetchMaybeAllowance(owner.rpc, allowancePda, { commitment: 'confirmed' });
      if (!state.exists) throw new Error(`no allowance at ${allowancePda}`);
      const [budget, mine] = await Promise.all([balance(allowancePda), balance(owner.payer.address)]);
      if (state.data.expiresAt <= BigInt(Math.floor(Date.now() / 1000) + 60)) log('allowance expired; not refilling');
      else if (budget < min && mine >= add + reserve) {
        const sent = await owner.sendTransaction([await getSetAllowanceInstructionAsync({
          owner: owner.payer, agent: agentKey, perBetCap: state.data.perBetCap, expiresAt: state.data.expiresAt, deposit: add,
        })]);
        log(`budget ${Number(budget) / 1e9} SOL, owner ${Number(mine) / 1e9} SOL: added ${Number(add) / 1e9} SOL, tx ${sent.context.signature}`);
      } else if (budget < min) log(`budget ${Number(budget) / 1e9} SOL is low, but the owner has only ${Number(mine) / 1e9} SOL`);
    } catch (error) {
      log(`refill check failed: ${(error as Error).message.slice(0, 120)}`);
    }
    await new Promise(resolve => setTimeout(resolve, every));
  }
} else if (command !== 'status') {
  throw new Error('usage: allowance.ts grant|status|revoke|refill --owner <keypair.json> --agent <address>');
}
const state = await fetchMaybeAllowance(owner.rpc, allowancePda, { commitment: 'confirmed' });
if (!state.exists) console.log(`no allowance at ${allowancePda}`);
else {
  const balance = (await owner.rpc.getBalance(allowancePda, { commitment: 'confirmed' }).send()).value;
  const d = state.data;
  console.log(`allowance ${allowancePda}: owner ${d.owner}, agent ${d.agent}, cap ${Number(d.perBetCap) / 1e9} SOL/bet, ` +
    `expires ${new Date(Number(d.expiresAt) * 1000).toISOString()}, account balance ${Number(balance) / 1e9} SOL, ` +
    `spent ${Number(d.spent) / 1e9} SOL over ${d.bets} bet(s)`);
}
