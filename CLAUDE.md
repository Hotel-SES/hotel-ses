@AGENTS.md

# Working on Hotel SES

- A push to `main` is a production deploy (Vercel). `.env.local` points at the production Supabase project.
- Checks before every commit: `npm run typecheck`, `npm test`, `npm run build`.

## Database (Supabase CLI, linked to production)

- Migrations live in `supabase/migrations/`. Preview, then apply:
  - `supabase db push --remote --dry-run`
  - `supabase db push --remote --yes`
- Run a SQL file: `supabase db query --remote --read-only -f file.sql` (reads); `--yes` instead of `--read-only` for writes. The JSON result has a `rows` array.
- Try a write first inside `begin; … rollback;` in one file, run with `--yes`: nothing stays.
  - To act as an account in such a trial, set `request.jwt.claims` (`sub`, `role`, `app_metadata`) with `set_config(…, true)` after `set local role authenticated`; a helper that reads `auth.users` must be `security definer`.
- Zero downtime: a migration only adds while the deployed app still uses the old objects. Drop them in a later migration, once the new app is live.
- Row rules: a SELECT policy must test the row's own columns. `INSERT … RETURNING` checks it against the snapshot before the insert, so looking the row up again by id fails there.

## Helpers in `scripts/`

- `node scripts/dev_login_as.mjs --app <port>`, then open `http://localhost:3099/as/<username>?to=/calendar`: signs that account in to the local app without its password, to test each role. Local only; it uses `SUPABASE_SECRET_KEY` and works on whatever database `.env.local` points at. Write a `?` inside `to` as `%3F`.
  - Demo accounts by role: syrine.ellouze (admin), mohamed.mejri (it), tarek.rekik (rh), ahmed.dridi (reception), nour.sassi (chef, housekeeping). Never write passwords anywhere.
- `node scripts/apply_edits.mjs <root> <edits.mjs>`: many exact-text (or RegExp) replacements in one run; reports misses, keeps CRLF, and leaves `$$` intact.
  - Never edit SQL through `String.replace(a, "string")` or inline `node -e`: `$$` collapses to `$` and breaks dollar-quoted functions.
- Production build for browser tests: `npm run build`, then `npx next start -p 3011`. Rebuild after every code change.
