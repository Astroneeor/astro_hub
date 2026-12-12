# Running Station

Two stacks in `~/docker-stacks/stacks/`:

| Stack | What | Data |
|---|---|---|
| `supabase-station` | database, sign-in, data API, file storage | `/mnt/storage/data/supabase-station` |
| `station` | the app and its server, at `station.neeorlab.dev` | none; its `.env` holds the master key |

## The master key

`STATION_MASTER_KEY_1` in `~/docker-stacks/stacks/station/.env` unlocks everyone's data. The nightly backup leaves it
out on purpose. **If it's lost, every account's data is gone for good, backups included.** To copy it into a password
manager, run this in your own terminal, not in a chat:

```
grep MASTER_KEY ~/docker-stacks/stacks/station/.env
```

Never edit or delete a key that has been used. To change keys, add `STATION_MASTER_KEY_2` to `.env` and to
`compose.yaml`; new accounts use the highest number, and older accounts keep opening with the old one.

## Update

```
cd ~/docker-stacks/stacks/station && docker compose build && docker compose up -d
```

Devices pick up the new version the next time Station is opened. If `deploy/compose.yaml` or
`deploy/supabase.local.yml` changed, copy it into its stack first. Migrations can be re-run safely:

```
docker exec -i supabase-station-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/migrations/0001_station.sql
```

## Turnstile and Google

`deploy/set-secrets.sh turnstile` and `deploy/set-secrets.sh google` ask for the keys without showing them.

- Turnstile: add `station.neeorlab.dev` to a widget at dash.cloudflare.com → Turnstile.
- Google: a separate Google Cloud project → OAuth client → Web application, with the return address
  `https://station.neeorlab.dev/auth/v1/callback`.

## Open or close sign-ups

Only open them with Turnstile on. In `~/docker-stacks/stacks/supabase-station/.env` set `DISABLE_SIGNUP` to `false`
(open) or `true` (closed), then `docker compose up -d auth` in that folder. At most 50 accounts can exist; the number
is in `hook_before_user_created` in the migration.

## Backups and restoring

`backup-supabase.sh` (03:30 nightly, kept 14 days) writes `db-supabase-station-*.sql.gz` and
`storage-supabase-station-*.tar.gz` to `/mnt/share/backups/supabase`. Both hold only encrypted contents, and are
useless without the master key. To restore: stop both stacks, start an empty `db`, load the dump as
`supabase_admin`, unpack the archive into `/mnt/storage/data/supabase-station`, then start both stacks.

## Take it offline

`docker compose down` in `stacks/station`. Data is untouched. (Move the folder to `~/docker-stacks/disabled/` too, or
the half-hourly heal timer starts it again.)
