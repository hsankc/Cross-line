// Sets up the test SOL faucet of the Blink worker (lead-owned). DEMO: devnet, test SOL only.
// Creates a separate faucet keypair (keys/faucet/faucet.json, gitignored), tops it up from the
// operator to --target SOL, and writes its secret key to blink/.dev.vars as FAUCET_KEY (gitignored),
// so the operator key never goes to the worker. Prints addresses and balances, never the key.
// Usage: CLUSTER=devnet npx tsx oracle/src/faucet-setup.ts [--target 4]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lamports } from '@solana/kit';
import { getTransferSolInstruction } from '@solana-program/system';
import { connect, demoKeypair, ROOT, signerAt } from './chain.ts';

const i = process.argv.indexOf('--target');
const target = BigInt(Math.round(Number(i > 0 ? process.argv[i + 1] : '4') * 1e9));
const client = await connect();
const path = await demoKeypair('faucet', 'faucet');
const faucet = await signerAt(path);
const balance = async () => (await client.rpc.getBalance(faucet.address, { commitment: 'confirmed' }).send()).value;

const before = await balance();
if (before < target) {
  const ix = getTransferSolInstruction({ source: client.payer, destination: faucet.address, amount: lamports(target - before) });
  await client.sendTransaction([ix]);
}
console.log(`faucet ${faucet.address}: ${Number(before) / 1e9} -> ${Number(await balance()) / 1e9} SOL`);

const vars = fileURLToPath(new URL('blink/.dev.vars', ROOT));
const lines = (existsSync(vars) ? readFileSync(vars, 'utf8') : '').split(/\r?\n/).filter(l => l && !l.startsWith('FAUCET_KEY='));
lines.push(`FAUCET_KEY=${readFileSync(path, 'utf8').trim()}`);
writeFileSync(vars, `${lines.join('\n')}\n`);
console.log('wrote FAUCET_KEY to blink/.dev.vars');
