#!/bin/bash
# Installs ProductWatch as a systemd service on a Linux server.
# Run it on the server with sudo. deploy/to-server.sh does this for you.
# The service starts at boot and restarts after a crash.
set -euo pipefail

NODE_VERSION=22.20.0
export PATH="/usr/local/bin:$PATH"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
OWNER="$(stat -c %U "$DIR")"

# Node.js 22 from nodejs.org, if the server does not have it.
if ! node -e 'process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)' 2>/dev/null; then
  case "$(uname -m)" in
    x86_64) ARCH=x64 ;;
    aarch64) ARCH=arm64 ;;
    *) echo "This CPU type is not supported: $(uname -m)" >&2; exit 1 ;;
  esac
  NAME="node-v$NODE_VERSION-linux-$ARCH"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/$NAME.tar.gz" |
    tar -xz -C /usr/local --strip-components=1 "$NAME/bin" "$NAME/lib" "$NAME/include" "$NAME/share"
fi

# A server with little memory needs a swap file, or npm can stop before it finishes.
if [[ ! -e /swapfile ]] && (( $(awk '/MemTotal/ {print $2}' /proc/meminfo) < 2000000 )); then
  dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

sudo -H -u "$OWNER" env PATH="$PATH" npm ci --prefix "$DIR" --no-audit --no-fund

cat > /etc/systemd/system/productwatch.service <<UNIT
[Unit]
Description=ProductWatch
After=network-online.target
Wants=network-online.target

[Service]
User=$OWNER
WorkingDirectory=$DIR
ExecStart=/usr/local/bin/node --env-file=.env --import tsx src/index.ts
Restart=always
RestartSec=60

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --quiet productwatch
systemctl restart productwatch
echo "ProductWatch is running. Log: journalctl -u productwatch -f"
