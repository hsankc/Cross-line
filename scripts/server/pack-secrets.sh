#!/usr/bin/env bash
# Run on the PC (Git Bash). Packs what the server needs and git does not have into
# crossline-secrets.tar.gz (gitignored): devnet keys, the RPC URL, the Blink/faucet vars.
# DEMO: devnet keys only. The other API keys in .env stay on this PC.
# Usage: bash scripts/server/pack-secrets.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
out=crossline-secrets.tar.gz
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/keys" "$tmp/blink"

grep -E '^RPC_URL=' .env > "$tmp/.env"
cp "$HOME/.config/solana/id.json" "$tmp/keys/operator.json"   # oracle and camera admin (devnet)
cp -r keys/bots keys/hosts keys/faucet "$tmp/keys/"            # demo bots, camera hosts, faucet
cp keys/agent.json keys/agent-owner.json "$tmp/keys/"          # example agent and the demo owner that refills its budget
cp blink/.dev.vars "$tmp/blink/.dev.vars"                      # RPC_URL and FAUCET_KEY for the worker

tar -czf "$out" -C "$tmp" .env keys blink
echo "wrote $out ($(wc -c < "$out") bytes)"
echo "Upload it to Oracle Cloud Shell, copy it to the server, then delete it. Never commit or share it."
