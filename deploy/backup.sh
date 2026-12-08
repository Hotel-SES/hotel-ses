#!/usr/bin/env bash
# Nightly backup of the self-hosted Supabase: database (roles + full dump) and the
# stored files, kept 14 days here and copied off the VPS with rclone.
# Run by root's crontab (deploy/README.md): 30 2 * * * /opt/hotel-ses/backup.sh
# A backup only counts once it has been restored: deploy/README.md, « Restore ».
set -euo pipefail

SUPABASE_DIR=/opt/supabase
DEST=/var/backups/hotel-ses
REMOTE=${BACKUP_REMOTE:-offsite:hotel-ses-backups} # rclone remote, set up once
KEEP_DAYS=14
stamp=$(date -u +%Y-%m-%dT%H%MZ)
dir="$DEST/$stamp"
mkdir -p "$dir"

# roles first (passwords of the Supabase service roles), then the database itself
docker exec supabase-db pg_dumpall -U postgres --roles-only > "$dir/roles.sql"
docker exec supabase-db pg_dump -U postgres -d postgres -Fc > "$dir/postgres.dump"
# the files behind storage.objects (local file backend)
tar -C "$SUPABASE_DIR/volumes" -czf "$dir/storage.tar.gz" storage

# a dump that pg_restore cannot list is not a backup
docker exec -i supabase-db pg_restore --list < "$dir/postgres.dump" > /dev/null

find "$DEST" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

if command -v rclone > /dev/null; then
  rclone copy "$dir" "$REMOTE/$stamp"
  rclone delete --min-age "${KEEP_DAYS}d" "$REMOTE"
else
  echo "rclone missing: backup kept on this VPS only" >&2
  exit 1
fi
