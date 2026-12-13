#!/bin/sh
# Pull the latest version and rebuild. Safe to run from cron, e.g.:
#   15 4 * * *  cd ~/streambuddy && ./scripts/update.sh >> update.log 2>&1
set -e
cd "$(dirname "$0")/.."
before=$(git rev-parse HEAD)
git pull --ff-only
after=$(git rev-parse HEAD)
if [ "$before" != "$after" ] || [ "$1" = "--force" ]; then
  docker compose build web
  docker compose up -d
  docker image prune -f
  echo "$(date) updated $before -> $after"
else
  echo "$(date) already up to date"
fi
