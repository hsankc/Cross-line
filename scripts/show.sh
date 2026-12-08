#!/usr/bin/env bash
# Switch the devnet show: bash scripts/show.sh live | replay | stop   (DEMO, test SOL only)
#   live   = live public cameras; TUNNEL=cloudflared (default, outbound 443/7844) or ssh (outbound 22)
#            (stops only the live tunnel to port 8787, never the Blink tunnel)
#            BLINK_PROXY=1 also serves the Blink worker through the live tunnel (blink-host --tunnel none)
#   replay = pre-recorded world clips counted offline
# Stops whatever show is running first. Logs: $HOME/../crossline-logs or ./crossline-logs
set -u
cd "$(dirname "$0")/.."
LOGS="${CROSSLINE_LOGS:-collab/logs}"
mkdir -p "$LOGS"
# A private RPC (e.g. Helius devnet) from the gitignored .env, if set; otherwise the public devnet RPC.
if [ -f .env ] && grep -q "^RPC_URL=" .env; then export "$(grep -m1 "^RPC_URL=" .env)"; fi
stop() {
  powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { (\$_.Name -eq 'node.exe' -and \$_.CommandLine -match 'live-video|replay-show|bots') -or (\$_.Name -match '^(ssh|cloudflared)\.exe$' -and \$_.CommandLine -match '127\.0\.0\.1:8787') } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }" > /dev/null 2>&1
  sleep 2
}
case "${1:-}" in
  stop) stop; echo "show stopped" ;;
  live)
    stop
    (CLUSTER=devnet YOLOX_MODEL=${YOLOX_MODEL:-tiny} YOLOX_THREADS=${YOLOX_THREADS:-6} VIDEO_FPS=${VIDEO_FPS:-8} nohup npm -w oracle run live:video -- --publish --tunnel ${TUNNEL:-cloudflared} ${BLINK_PROXY:+--blink-proxy} > "$LOGS/oracle.log" 2>&1 &)
    sleep 3
    (CLUSTER=devnet nohup npm -w oracle run bots -- --count 2 > "$LOGS/bots.log" 2>&1 &)
    echo "live show started (log $LOGS/oracle.log)" ;;
  replay)
    stop
    (CLUSTER=devnet nohup npm -w oracle run replay:show > "$LOGS/replay.log" 2>&1 &)
    sleep 3
    (CLUSTER=devnet nohup npm -w oracle run bots -- --count 2 > "$LOGS/bots.log" 2>&1 &)
    echo "replay show started (log $LOGS/replay.log)" ;;
  *) echo "usage: bash scripts/show.sh live|replay|stop" ;;
esac
