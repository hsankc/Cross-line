#!/usr/bin/env bash
# Sets up Crossline on a fresh Ubuntu server (Oracle Cloud Always Free Arm). DEMO: devnet, test SOL only.
# Installs Node 22 and cloudflared, clones the repo, unpacks the secrets made by pack-secrets.sh,
# installs packages and the YOLOX models, and runs four systemd services that restart on failure
# and on reboot: the show (replay or live cameras), the demo bots, the example agent and the
# Blink worker with its tunnel, plus a refill loop that tops up the agent's budget from its owner's winnings. No inbound port is needed: the tunnels are outbound.
#
# Usage, on the server, with crossline-secrets.tar.gz in the home folder:
#   curl -fsSL https://raw.githubusercontent.com/hsankc/Cross-line/main/scripts/server/setup.sh -o setup.sh
#   GITHUB_TOKEN=<token> SHOW=live bash setup.sh        # SHOW=replay for the recorded clips
# GITHUB_TOKEN: a fine-grained token for hsankc/Cross-line only, permission Contents: read and write.
# It lets the server push the open data and the Blink address to the evidence branch.
# Run it again to update the code or switch SHOW; it is safe to repeat.
set -euo pipefail
SHOW="${SHOW:-replay}"
REPO_DIR="$HOME/Cross-line"
SECRETS="${SECRETS:-$HOME/crossline-secrets.tar.gz}"
OWNER=8NUSHqAzgzxDY7gJf6N6pxtdvxLAZn7BE3HLGwTJ16qy   # wallet that gave the example agent its budget
AGENT=2Y8oVcoB5Bonkh1XMr8e8KSZkEAgqxhCJgV9k5jwfuLC   # the example agent's key
case "$SHOW" in replay|live) ;; *) echo "SHOW must be replay or live"; exit 1;; esac
[ -f "$SECRETS" ] || [ -f "$REPO_DIR/keys/operator.json" ] || { echo "missing $SECRETS"; exit 1; }
[ -n "${GITHUB_TOKEN:-}" ] || [ -f "$HOME/.git-credentials" ] || { echo "set GITHUB_TOKEN"; exit 1; }

echo "== system packages"
sudo apt-get update -y
sudo apt-get install -y git curl ca-certificates
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
if ! command -v cloudflared >/dev/null; then
  curl -fsSL -o /tmp/cloudflared.deb \
    "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$(dpkg --print-architecture).deb"
  sudo dpkg -i /tmp/cloudflared.deb
fi

echo "== code"
[ -d "$REPO_DIR/.git" ] || git clone https://github.com/hsankc/Cross-line.git "$REPO_DIR"
cd "$REPO_DIR"
git pull --ff-only
git config user.name "Crossline oracle"
git config user.email "oracle@users.noreply.github.com"
if [ -n "${GITHUB_TOKEN:-}" ]; then
  git config --global credential.helper store
  (umask 077; printf 'https://x-access-token:%s@github.com\n' "$GITHUB_TOKEN" > "$HOME/.git-credentials")
fi

echo "== secrets"
if [ -f "$SECRETS" ]; then
  tar -xzf "$SECRETS" -C "$REPO_DIR"
  rm -f "$SECRETS"
fi
chmod -R go-rwx keys .env blink/.dev.vars
add_env() { grep -q "^$1=" .env || echo "$1=$2" >> .env; }
add_env KEYPAIR "$REPO_DIR/keys/operator.json"
add_env CLUSTER devnet
add_env CLOUDFLARED "$(command -v cloudflared)"
add_env YOLOX_MODEL nano   # the fastest model; 2 Arm cores
add_env YOLOX_THREADS 2
add_env VIDEO_FPS 8

echo "== packages"
npm ci --no-audit --no-fund

echo "== YOLOX models"
for m in s tiny nano; do
  f="oracle/models/yolox_$m.onnx"
  [ -s "$f" ] || curl -fsSL -o "$f" "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_$m.onnx"
done

echo "== services"
show_cmd="npm -w oracle run replay:show"
[ "$SHOW" = live ] && show_cmd="npm -w oracle run live:video -- --publish --tunnel cloudflared"
unit() { # unit <name> <command>
  sudo tee "/etc/systemd/system/crossline-$1.service" >/dev/null <<EOF
[Unit]
Description=Crossline $1 (DEMO, devnet)
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$REPO_DIR
EnvironmentFile=$REPO_DIR/.env
ExecStart=/bin/bash -c '$2'
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF
}
unit show "$show_cmd"
unit bots "npm -w oracle run bots -- --count 2"
unit agent "npx tsx agent/agent.ts --owner $OWNER"
unit refill "npx tsx agent/allowance.ts refill --owner keys/agent-owner.json --agent $AGENT --min 0.1 --budget 0.2 --reserve 0.1"
unit blink "npx tsx oracle/src/blink-host.ts"
sudo systemctl daemon-reload
sudo systemctl enable crossline-show crossline-bots crossline-agent crossline-refill crossline-blink
sudo systemctl restart crossline-show crossline-bots crossline-agent crossline-refill crossline-blink

echo "== done ($SHOW show)"
sleep 5
for s in show bots agent refill blink; do printf '%-7s %s\n' "$s" "$(systemctl is-active crossline-$s)"; done
echo "Logs: journalctl -u crossline-show -f   (or crossline-blink, crossline-agent, crossline-bots)"
