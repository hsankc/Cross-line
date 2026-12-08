// Hosts the Blink worker (blink/) from this machine without a Cloudflare account (lead-owned).
// DEMO: devnet, test SOL only.
// Runs `wrangler dev` on 127.0.0.1:8788 and a public tunnel to that port ONLY, checks the
// public address answers, then writes it to the evidence branch as live/blink.json. The web app
// reads that file, so the Share as Blink button and the stable /#/blink link follow the tunnel
// when it restarts with a new address. With a Cloudflare account, `npm -w blink run deploy`
// gives a fixed address instead.
// Usage: npx tsx oracle/src/blink-host.ts [--tunnel ssh|none]   (RPC_URL for the worker comes from blink/.dev.vars)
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

/** Publish the address once it answers; then keep checking it, since a tunnel can die while its process lives on. */
let published: string | undefined;
let current: string | undefined;
async function announce(url: string, child: ChildProcess) {
  for (let i = 0; i < 20 && !(await answers(url)); i++) await sleep(3000);
  if (url !== current) return;
  if (!(await answers(url))) { log(`tunnel ${url} does not answer; restarting it`); child.kill(); return; }
  log(`Blink up: ${url}/api/actions/bet`);
  if (published !== url) {
    published = url;
    await publishFiles([{ path: 'live/blink.json', data: JSON.stringify({ url, updatedAt: nowSecs() }) }],
      { message: 'Update Blink address' }).catch(error => log(`publish failed: ${(error as Error).message.slice(0, 100)}`));
    log('published live/blink.json');
  }
  // A network change (or a rotated address) leaves a dead tunnel behind: restart it after three missed checks.
  let misses = 0;
  const watchdog = setInterval(() => {
    if (url !== current) { clearInterval(watchdog); return; }
    void answers(url).then(ok => {
      misses = ok ? 0 : misses + 1;
      if (misses < 3 || url !== current) return;
      clearInterval(watchdog);
      log(`tunnel ${url} stopped answering, restarting it`);
      child.kill();
    });
  }, 60_000);
  child.once('close', () => clearInterval(watchdog));
}

/**
 * Cloudflare quick tunnel by default. `--tunnel ssh` uses an SSH reverse tunnel through localhost.run
 * instead (outbound port 22 only), for networks where Cloudflare's edge is blocked or rate-limited.
 */
const tunnelMode = process.argv.includes('--tunnel') ? process.argv[process.argv.indexOf('--tunnel') + 1] : process.env.TUNNEL ?? 'cloudflared';

function startTunnel() {
  const ssh = tunnelMode === 'ssh';
  const binary = process.env.CLOUDFLARED ?? fileURLToPath(new URL('oracle/bin/cloudflared.exe', ROOT));
  const child = ssh
    ? spawn('ssh', ['-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=20', '-o', 'ExitOnForwardFailure=yes',
      '-R', `80:127.0.0.1:${PORT}`, 'nokey@localhost.run'], { stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(binary, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--edge-ip-version', '4', '--url', local], { stdio: ['ignore', 'ignore', 'pipe'] });
  let buffer = '';
  const onData = (chunk: string) => {
    // Scan before trimming: localhost.run prints the address at the start of a long chunk, and prints a new one when it rotates.
    const text = buffer + chunk;
    buffer = text.slice(-8000);
    const url = ssh
      ? [...text.matchAll(/https:\/\/[a-z0-9.-]+\.lhr\.life/g)].at(-1)?.[0]
      : text.includes('Registered tunnel connection') ? /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(text)?.[0] : undefined;
    if (!url || url === current) return;
    current = url;
    void announce(url, child);
  };
  child.stdout?.setEncoding('utf8').on('data', onData);
  child.stderr?.setEncoding('utf8').on('data', onData);
  child.on('error', error => log(`tunnel: ${error.message}`));
  child.on('close', code => {
    current = undefined;
    log(`tunnel stopped (${code}), restarting in 10 s`);
    setTimeout(startTunnel, 10_000);
  });
}

await syncEvidence();
await startWorker();
// --tunnel none: worker only; the live show's feed passes Blink requests through its own tunnel (live-video --blink-proxy).
if (tunnelMode !== 'none') startTunnel();
process.on('SIGINT', () => { worker?.kill(); process.exit(0); });
