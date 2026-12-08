# Hosting on the OVH VPS

One OVH VPS-2 (Ubuntu 24.04, 4 vCores, 8 GB) runs everything for the hotel:

```
https://<SITE_HOST>  ──  Caddy (TLS, Let's Encrypt)
   ├─ /auth/v1  /rest/v1  /realtime/v1  /storage/v1  →  Supabase gateway (api-gw:8000)
   └─ everything else                                 →  the app (app:3000)
```

| Folder on the VPS | What | From |
|---|---|---|
| `/opt/supabase` | self-hosted Supabase, the official `docker/` folder at a pinned release, plus `docker-compose.override.yml` | [supabase/docker](https://github.com/supabase/supabase/tree/master/docker), `deploy/supabase.override.yml` |
| `/opt/hotel-ses` | the app and Caddy: `compose.yml`, `Caddyfile`, `backup.sh`, `.env` | this folder |

Only ports 22, 80 and 443 are open (`ufw`). Docker-published ports bypass `ufw`, so
nothing of Supabase is published on a public address (`supabase.override.yml`).

## Supabase services

Started: `docker compose up -d db auth rest realtime storage api-gw supavisor` (in `/opt/supabase`).
Not started: `functions` (the app has none), `imgproxy` (no image resizing asked of Supabase),
`studio` and `meta`. For Studio: `docker compose up -d studio`, open it through
`ssh -L 8000:...` only, and stop it afterwards.

## `/opt/hotel-ses/.env` (mode 600, never committed)

```
SITE_HOST=vps-xxxx.vps.ovh.net
APP_TAG=<commit running now; the deploy job rewrites it>
SUPABASE_SECRET_KEY=...        # the self-hosted secret key (/opt/supabase/.env)
VAPID_PRIVATE_KEY=...          # same pair as before, so phones keep their subscription keys
VAPID_SUBJECT=https://vps-xxxx.vps.ovh.net
```

`NEXT_PUBLIC_*` are not here: they are fixed when the image is built (GitHub repository variables).

## Deploys

A push to `main` = a production deploy, once the repository variable `DEPLOY_ENABLED` is `true`.
CI checks, builds the image, loads it on the VPS over SSH and restarts the app
(`.github/workflows/ci.yml`). GitHub settings it needs:

- variables: `DEPLOY_ENABLED`, `DEPLOY_HOST`, `DEPLOY_USER`, `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
- secrets: `DEPLOY_SSH_KEY` (a key used only for deploys), `DEPLOY_KNOWN_HOSTS` (`ssh-keyscan <host>`)

Rollback: images of the last 30 days stay on the VPS (`docker image ls hotel-ses`). Set
`APP_TAG` in `.env` to the earlier commit, then `docker compose up -d app`.

## Backups

`backup.sh`, nightly from root's crontab: roles + `pg_dump` + the storage files,
14 days on the VPS and copied off it with rclone (remote `offsite:`). OVH's own
backup (Premium, 7 days) is the second net.

### Restore (test it; an untested backup is not a backup)

```
docker exec -i supabase-db psql -U postgres -c 'create database restore_test'
docker exec -i supabase-db pg_restore -U postgres -d restore_test --no-owner < postgres.dump
```

Compare row counts with the live database, then drop `restore_test`.
