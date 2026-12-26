#!/bin/zsh
# Stops the launchd agent on this Mac and removes it, so that it does not start at the next login.
set -euo pipefail

LABEL="com.productwatch"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "ProductWatch does not run on this Mac now. To install it again: ./deploy/install-agent.sh"
