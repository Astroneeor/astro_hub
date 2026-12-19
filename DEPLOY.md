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

Devices open the copy they have, fetch the new version in the background, and switch to it the next time Station is
put away or reopened. If `deploy/compose.yaml` or
`deploy/supabase.local.yml` changed, copy it into its stack first. Migrations can be re-run safely:

```
for m in supabase/migrations/*.sql; do docker exec -i supabase-station-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$m"; done
```

## Connected assistants

People can make access keys that let an assistant or a script read their projects, tasks and notes, and add or edit if
they allow it, through `/mcp` and `/v1`. It is off until `ASSISTANT_USERS` is set in `~/docker-stacks/stacks/station/.env`: account ids with commas between
them, or `all`. Clearing it stops every key at once. Find an account's id with:

```
docker exec -it supabase-station-db psql -U postgres -d postgres -c 'select id, email from auth.users'
```

Update the privacy page and terms before setting `all`: a cloud assistant receives whatever someone shares with it.

## Turnstile and Google

`deploy/set-secrets.sh turnstile` and `deploy/set-secrets.sh google` ask for the keys without showing them.

- Turnstile: add `station.neeorlab.dev` to a widget at dash.cloudflare.com → Turnstile.
- Google: a separate Google Cloud project → OAuth client → Web application, with the return address
  `https://station.neeorlab.dev/auth/v1/callback`.

## Feature requests

The "Request a feature" form emails `support@neeorlab.dev` from `requests@neeorlab.dev` through Resend. Station
uses the same Resend key as the sign-in emails, kept as `RESEND_API_KEY` in `~/docker-stacks/stacks/station/.env`
(copy it from `SMTP_PASS` in the supabase-station `.env`). `support@` needs a rule in Cloudflare → Email Routing.
Change the addresses with `FEEDBACK_TO` / `FEEDBACK_FROM`. Without a key the form says requests aren't set up.

## Open or close sign-ups

Only open them with Turnstile on. In `~/docker-stacks/stacks/supabase-station/.env` set `DISABLE_SIGNUP` to `false`
(open) or `true` (closed), then `docker compose up -d auth` in that folder. At most 50 accounts can exist; the number
is in `hook_before_user_created` in the migration.

## Backups and restoring

`backup-supabase.sh` (03:30 nightly, kept 14 days) writes `db-supabase-station-*.sql.gz` and
`storage-supabase-station-*.tar.gz` to `/mnt/share/backups/supabase`. Records and files in them are encrypted
and can't be read without the master key. The database part also holds email addresses, scrambled passwords, and when
and where people signed in, so keep it private. Sign-in sessions are left out, because anyone holding one could open
that account: after a restore everyone signs in again.

**If the database itself may have leaked,** sign everyone out at once, then ask people to change their passwords:

```
docker exec supabase-station-db psql -U supabase_admin -d postgres -c 'truncate auth.sessions, auth.one_time_tokens, auth.flow_state cascade'
```

To restore, with both stacks stopped and `/mnt/storage/data/supabase-station` moved aside (the steps below were tried on
a copy on 2026-12-12; the "already exists" errors while loading are normal):

```
mkdir -p /mnt/storage/data/supabase-station/db
tar -C /mnt/storage/data/supabase-station -xzf storage-supabase-station-<date>.tar.gz      # the files
cd ~/docker-stacks/stacks/supabase-station && docker compose up -d db                       # wait until it's healthy
docker exec supabase-station-db psql -U supabase_admin -d postgres -c 'drop schema auth cascade; drop schema storage cascade'
zcat db-supabase-station-<date>.sql.gz | docker exec -i supabase-station-db psql -U supabase_admin -d postgres
docker exec -i supabase-station-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < <checkout>/supabase/migrations/0001_station.sql   # then 0002 and 0003, the same way
docker compose up -d && cd ../station && docker compose up -d
```

The last migration run matters: a fresh database hands out wider table permissions, and it takes them back.

## Take it offline

`docker compose down` in `stacks/station`. Data is untouched. (Move the folder to `~/docker-stacks/disabled/` too, or
the half-hourly heal timer starts it again.)
