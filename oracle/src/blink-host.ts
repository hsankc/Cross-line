// Hosts the Blink worker (blink/) from this machine without a Cloudflare account (lead-owned).
// DEMO: devnet, test SOL only.
// Runs `wrangler dev` on 127.0.0.1:8788 and a Cloudflare quick tunnel to that port ONLY, checks the
// public address answers, then writes it to the evidence branch as live/blink.json. The web app
// reads that file, so the Share as Blink button and the stable /#/blink link follow the tunnel
// when it restarts with a new address. With a Cloudflare account, `npm -w blink run deploy`
// gives a fixed address instead.
// Usage: npx tsx oracle/src/blink-host.ts   (RPC_URL for the worker comes from blink/.dev.vars)
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nowSecs, ROOT, sleep } from './chain.ts';
import { publishFiles, syncEvidence } from './publish.ts';

const PORT = 8788;
const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
const local = `http://127.0.0.1:${PORT}`;

async function answers(base: string) {
  try {
    const res = await fetch(`${base}/actions.json`, { signal: AbortSignal.timeout(15_000) });
    return res.ok;
  } catch { return false; }
}

let worker: ChildProcess | undefined;
async function startWorker() {
  if (await answers(local)) { log(`worker already running on ${local}`); return; }
  worker = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1'], {
    cwd: fileURLToPath(new URL('blink/', ROOT)), stdio: 'ignore', shell: true,
  });
  worker.on('close', code => { log(`worker stopped (${code}), restarting in 5 s`); setTimeout(() => void startWorker(), 5000); });
  for (let i = 0; i < 60 && !(await answers(local)); i++) await sleep(2000);
  log(await answers(local) ? `worker up on ${local}` : 'worker did not answer yet');
}

function startTunnel() {
  const binary = process.env.CLOUDFLARED ?? fileURLToPath(new URL('oracle/bin/cloudflared.exe', ROOT));
  const child = spawn(binary, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--edge-ip-version', '4', '--url', local], { stdio: ['ignore', 'ignore', 'pipe'] });
  let announced = false;
  let buffer = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    buffer = (buffer + chunk).slice(-8000);
    const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(buffer)?.[0];
    if (!url || announced || !buffer.includes('Registered tunnel connection')) return;
    announced = true;
    void (async () => {
      for (let i = 0; i < 20 && !(await answers(url)); i++) await sleep(3000);
      if (!(await answers(url))) { log(`tunnel ${url} does not answer; restarting it`); child.kill(); return; }
      log(`Blink up: ${url}/api/actions/bet`);
      await publishFiles([{ path: 'live/blink.json', data: JSON.stringify({ url, updatedAt: nowSecs() }) }],
        { message: 'Update Blink address' }).catch(error => log(`publish failed: ${(error as Error).message.slice(0, 100)}`));
      log('published live/blink.json');
    })();
  });
  child.on('error', error => log(`tunnel: ${error.message}`));
  child.on('close', code => { log(`tunnel stopped (${code}), restarting in 10 s`); setTimeout(startTunnel, 10_000); });
}

await syncEvidence();
await startWorker();
startTunnel();
process.on('SIGINT', () => { worker?.kill(); process.exit(0); });
