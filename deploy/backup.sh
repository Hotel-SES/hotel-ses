#!/usr/bin/env bash
set -euo pipefail

SUPABASE_DIR=/opt/supabase
DEST=/var/backups/hotel-ses
REMOTE=${BACKUP_REMOTE:-offsite:hotel-ses-backups}
KEEP_DAYS=14
stamp=$(date -u +%Y-%m-%dT%H%MZ)
dir="$DEST/$stamp"
mkdir -p "$dir"

docker exec supabase-db pg_dumpall -U postgres --roles-only > "$dir/roles.sql"
docker exec supabase-db pg_dump -U postgres -d postgres -Fc > "$dir/postgres.dump"
tar -C "$SUPABASE_DIR/volumes" -czf "$dir/storage.tar.gz" storage

docker exec -i supabase-db pg_restore --list < "$dir/postgres.dump" > /dev/null

find "$DEST" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

if command -v rclone > /dev/null; then
  rclone copy "$dir" "$REMOTE/$stamp"
  rclone delete --min-age "${KEEP_DAYS}d" "$REMOTE"
else
  echo "rclone missing: backup kept on this VPS only" >&2
  exit 1
fi
