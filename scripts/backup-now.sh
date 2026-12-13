#!/bin/sh
# Writes a consistent dump right now: backups/streambuddy-manual-<date-time>.sql.gz
set -e
cd "$(dirname "$0")/.."
mkdir -p backups
f="backups/streambuddy-manual-$(date +%Y-%m-%d-%H%M).sql.gz"
docker compose exec -T db pg_dump -U streambuddy streambuddy | gzip > "$f"
echo "$f ($(du -h "$f" | cut -f1))"
