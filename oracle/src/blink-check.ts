// End-to-end check of the Blink (lead-owned). DEMO: devnet, test SOL only.
// Does what a wallet does with a Solana Action: GET the card, POST the wallet address, sign the
// returned transaction and send it. Uses a demo bot key, never a real wallet.
// Usage: npx tsx oracle/src/blink-check.ts [--side range] [--amount 0.01] [--key keys/bots/bot-3.json] [--base <url>]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createKeyPairFromBytes, getBase64EncodedWireTransaction, getBase64Encoder, getSignatureFromTransaction,
  getTransactionDecoder, signTransaction, type Transaction,
} from '@solana/kit';
import { connect, ROOT, signerAt } from './chain.ts';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const side = arg('side', 'range');
const amount = arg('amount', '0.01');
const keyPath = fileURLToPath(new URL(arg('key', 'keys/bots/bot-3.json'), ROOT));
let base = arg('base', '');
if (!base) {
  const res = await fetch('https://raw.githubusercontent.com/hsankc/Cross-line/evidence/live/blink.json', { cache: 'no-store' });
  base = ((await res.json()) as { url: string }).url;
}
const signer = await signerAt(keyPath);
console.log(`Blink ${base}, wallet ${signer.address}`);

const card = await (await fetch(`${base}/api/actions/bet`)).json() as { title: string; description: string; disabled?: boolean; links?: { actions: { label: string; href: string }[] } };
console.log(`GET card: ${card.title}${card.disabled ? ' (disabled)' : ''}`);
console.log(card.links?.actions.map(a => `  [${a.label}] ${a.href}`).join('\n') ?? '  no buttons');
if (card.disabled) process.exit(1);

const post = await fetch(`${base}/api/actions/bet?side=${side}&amount=${amount}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: signer.address }),
});
const body = await post.json() as { transaction?: string; message?: string };
console.log(`POST ${post.status}: ${body.message ?? ''}`);
if (!body.transaction) process.exit(1);

const tx = getTransactionDecoder().decode(getBase64Encoder().encode(body.transaction)) as Transaction;
const keyPair = await createKeyPairFromBytes(new Uint8Array(JSON.parse(readFileSync(keyPath, 'utf8'))));
const signed = await signTransaction([keyPair], tx);
const client = await connect();
const sig = await client.rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' }).send();
console.log(`sent ${sig}`);
console.log(`https://explorer.solana.com/tx/${getSignatureFromTransaction(signed)}?cluster=devnet`);
