#!/bin/bash
# Copies ProductWatch from this computer to a Linux server and installs it there.
# Usage: deploy/to-server.sh user@host
# If SSH needs a key file, give its path in SSH_KEY. The path must have no spaces.
set -euo pipefail

HOST="${1:?Usage: deploy/to-server.sh user@host}"
cd "$(dirname "$0")/.."
SSH="ssh${SSH_KEY:+ -o IdentitiesOnly=yes -i $SSH_KEY}"

# The code: all files that git does not ignore.
rsync -az --delete -e "$SSH" \
  --exclude .git --exclude node_modules \
  --exclude .env --exclude watchlist.json --exclude state.json \
  --filter=':- .gitignore' ./ "${HOST}:ProductWatch/"

# The settings, the list and the state. They are copied only if the server does
# not have them. After the first copy, the server has the current ones.
for f in .env watchlist.json state.json; do
  if [[ -e $f ]]; then
    rsync -az --ignore-existing -e "$SSH" "$f" "${HOST}:ProductWatch/$f"
  fi
done

$SSH "$HOST" "chmod 600 ProductWatch/.env && sudo ProductWatch/deploy/install-service.sh"
