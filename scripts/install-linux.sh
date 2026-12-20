#!/usr/bin/env bash
# Installs the orca-agent-ulanzi service as a systemd user unit, run from this checkout.
#
#   scripts/install-linux.sh [--driver ulanzi-daemon|u-studio]
#
# Builds the service, writes ~/.orca-ulanzi/config.json when there is none, and starts the unit. It never touches
# your ulanzi-daemon pages: open the Orca agents page with `orca-agent-ulanzi open-page` or a button of your own.
set -euo pipefail

driver="ulanzi-daemon"
if [[ "${1:-}" == "--driver" ]]; then driver="${2:?give ulanzi-daemon or u-studio}"; fi
case "$driver" in ulanzi-daemon | u-studio) ;; *) echo "unknown driver: $driver" >&2; exit 2 ;; esac

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
node_bin="$(command -v node)" || { echo "node not found: install Node 22 or newer" >&2; exit 1; }
major="$("$node_bin" -p 'process.versions.node.split(".")[0]')"
if ((major < 22)); then echo "node $major is too old: install Node 22 or newer" >&2; exit 1; fi

echo "1. Building the service"
(cd "$repo" && pnpm install --frozen-lockfile >/dev/null && pnpm -C packages/ulanzi-service build >/dev/null)
cli="$repo/packages/ulanzi-service/dist/cli.mjs"

echo "2. Config"
"$node_bin" "$cli" init --driver "$driver"

echo "3. systemd user unit"
unit_dir="$HOME/.config/systemd/user"
mkdir -p "$unit_dir"
cat >"$unit_dir/orca-agent-ulanzi.service" <<UNIT
[Unit]
Description=Orca agents on an Ulanzi deck (orca-agent-ulanzi)
After=graphical-session.target

[Service]
Type=simple
ExecStart=$node_bin $cli run
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now orca-agent-ulanzi.service
systemctl --user --no-pager --lines=0 status orca-agent-ulanzi.service || true

echo
echo "Next:"
echo "  - Install the Orca plugin: Orca Settings, Plugins, Install from Git: https://github.com/tiagogclemente/orca-agent-ulanzi"
if [[ "$driver" == "ulanzi-daemon" ]]; then
  echo "  - ulanzi-daemon must reload its page on change: see docs/ulanzi-daemon.md"
  echo "  - Show the page: $node_bin $cli open-page"
else
  echo "  - Install the Ulanzi Studio plugin: see docs/u-studio.md"
fi
