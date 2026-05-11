#!/bin/zsh
set -e

cd "$(dirname "$0")"

PORT="${ANTIGRAVITY_CDP_PORT:-9000}"

echo "Starting Antigravity with local CDP remote debugging on port ${PORT}..."
echo "Keep this window open until Antigravity has started."
echo

open -na "Antigravity" --args "--remote-debugging-port=${PORT}"

echo "Antigravity launch requested."
echo "In Council Settings, enable Direct Chat (CDP) with host 127.0.0.1 and port ${PORT}."
