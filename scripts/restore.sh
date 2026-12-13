#!/bin/sh
# Restores a dump into an EMPTY database and starts Streambuddy.
#   ./scripts/restore.sh backups/streambuddy-2026-12-13.sql.gz
set -e
cd "$(dirname "$0")/.."
f="$1"
if [ -z "$f" ] || [ ! -f "$f" ]; then
  echo "usage: ./scripts/restore.sh <dump.sql.gz>"
  exit 1
fi
docker compose stop web worker 2>/dev/null || true
docker compose up -d --wait db
exists=$(docker compose exec -T db psql -U streambuddy -d streambuddy -tAc "select to_regclass('public.titles') is not null")
if [ "$exists" = "t" ]; then
  echo "The database is not empty. Restore only into a fresh database:"
  echo "  docker compose down && mv data/postgres data/postgres.old && ./scripts/restore.sh $f"
  exit 1
fi
echo "Restoring $f ..."
gunzip -c "$f" | docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U streambuddy -d streambuddy
docker compose up -d
echo "Done. Titles: $(docker compose exec -T db psql -U streambuddy -d streambuddy -tAc 'select count(*) from titles')"
