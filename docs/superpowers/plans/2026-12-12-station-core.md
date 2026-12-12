# Station Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the single-file Life Hub into Station: split files, accounts, encrypted Supabase sync, add-ons and the HABIT//GAME look, live at `https://station.neeorlab.dev`.

**Architecture:** Plain HTML, CSS and ordered classic scripts, no build step. One Deno server sends the app, passes a short list of sign-in paths to GoTrue, and offers `/api` for records and files. It encrypts with per-account keys locked by a master key, and calls PostgREST and Storage with the person's own token so row-level security always applies.

**Tech Stack:** Vanilla JS, Deno 2.9.9 (Docker image only), Supabase (Postgres 17.6.1.136, GoTrue v2.197.0, PostgREST v14.18, storage-api v1.81.0), Traefik via container labels. Playwright for browser tests only.

**Spec:** `docs/superpowers/specs/2026-12-12-station-core-design.md`

## Global Constraints

- App name **Station**; address `https://station.neeorlab.dev`; no second public hostname.
- No page framework, no build step. Classic scripts in one shared scope, in the original order.
- Scripts load only from Station and `https://challenges.cloudflare.com`.
- Themes: `locked` (default) and `mission`, chosen per device. No light theme.
- Passwords: minimum 10 characters. Account limit 50. Files: 25 MB each, 1 GB per account. Records: 4 MB each.
- AES-256-GCM, fresh random 12-byte IV per encryption. The master key exists only in the `station` stack's `.env`.
- The server never holds Supabase's service role key and never logs bodies, tokens or codes.
- Secrets are never printed, committed or requested in chat.
- WCAG AA text contrast in both themes; checked at 390px and 1280px.
- Work on branch `station`. Do not push. Do not touch other stacks' containers or data, except the Watchtower skip list and `backup-supabase.sh`, as the spec allows.
- Automated tests use throwaway containers named `station-test-<random>`, removed on exit.

## Review Focus

1. **Two tabs or devices open while one signs out:** the other tab must stop and show sign-in, not write data back into the wiped store. (Task 6)
2. **A device clock set far ahead:** its edits must not beat everyone else's forever. (Task 4)
3. **Connection drops mid-upload:** unsent records stay pending and nothing is duplicated. (Task 6)
4. **An item edited again while its previous version is uploading:** the newer edit must still be sent. (Task 6)
5. **Importing a Life Hub backup made by the old app:** it loads fully, including photos, and syncs. (Task 7)

## File Map

| Path | Job |
|---|---|
| `index.html` | skeleton, ordered `<script defer>` tags |
| `css/base.css`, `css/themes.css`, `css/account.css` | existing styles; theme tokens and shape rules; sign-in screens |
| `js/theme-init.js` | sets the theme before first paint |
| `js/core.js` … `js/boot.js` | the 26 scripts, names as marked in today's file |
| `js/account.js` | session, sign-in, sign-up, reset and sign-out screens |
| `js/addons.js` | add-on list and switches |
| `js/pwa.js`, `sw.js` | service worker registration; offline cache |
| `server/main.ts` | start-up, routing, security headers |
| `server/static.ts`, `auth_proxy.ts` | app files and version; sign-in pass-through |
| `server/crypto.ts`, `supabase.ts`, `records.ts`, `files.ts` | encryption; upstream calls; the `/api` handlers |
| `supabase/migrations/0001_station.sql` | tables, rules, functions |
| `deploy/Dockerfile`, `deploy/compose.yaml` | container and stack |
| `scripts/test.sh` | all server tests against throwaway containers |
| `tests/server/`, `tests/browser/` | Deno tests; Playwright tests (own `package.json`, never shipped) |

---

### Task 1: Split the file with no visible change

**Files:** Create `css/base.css`, `js/*.js`, `js/theme-init.js`, `js/pwa.js`, `tests/browser/{package.json,helpers.mjs,split.test.mjs}`. Modify `index.html`, `.gitignore`.

**Produces:** `helpers.mjs` exports `launch(): Promise<Browser>` (cached Chromium in `~/.cache/ms-playwright`, or `CHROME_PATH`), `serveDir(dir): Promise<{url, close}>` and `PAGES: string[]`, every registered page id.

- [ ] **Step 1:** Create branch `station`; commit the spec and this plan.
- [ ] **Step 2:** Write `split.test.mjs`. It loads the original page (`git show 911396e:index.html`) and the split one with the clock fixed at `2026-12-12T15:00:00-07:00` and `Math.random` seeded. For each id in `PAGES` at 390px and 1280px:

```js
assert.equal(split.contentHtml, original.contentHtml);
assert.deepEqual(split.consoleErrors, []);
assert.ok(pixelDiffRatio(split.png, original.png) < 0.001);
```

- [ ] **Step 3:** Run `node --test tests/browser/split.test.mjs`. Expected: FAIL, files missing.
- [ ] **Step 4:** Cut the file at its `/* ===== name.js ===== */` markers with a throwaway script, not by hand. Styles go to `css/base.css`, the head script to `theme-init.js`, the last script to `pwa.js`. Concatenating the 26 files must reproduce the original script text exactly.
- [ ] **Step 5:** Run the test. Expected: PASS for every page at both widths.
- [ ] **Step 6:** Commit `refactor: split single file into css and js`.

### Task 2: Deno server for the app's own files

**Files:** Create `server/main.ts`, `server/static.ts`, `deno.json`, `deploy/Dockerfile`, `scripts/test.sh`, `tests/server/static_test.ts`, `vendor/`, `fonts/`. Modify `sw.js`, `js/files.js`, `js/finimport.js`, `index.html`, `css/base.css`.

**Produces:**
- `interface Config { authUrl: string; restUrl: string; storageUrl: string; masterKeys: Map<number, CryptoKey>; currentKey: number; turnstileSiteKey: string; googleEnabled: boolean; publicUrl: string }`
- `createHandler(cfg: Config, root: string): (req: Request) => Promise<Response>`
- `loadStatic(root: string): Promise<{ version: string; files: string[]; serve(req: Request): Promise<Response> }>`
- `GET /healthz` → `ok`. `GET /config.json` → `{ turnstileSiteKey, googleEnabled, version }`.

- [ ] **Step 1:** Write tests:
  - `/` and `/js/core.js` return 200 with the right content type and `Cache-Control: no-cache`.
  - `/server/main.ts`, `/.git/config`, `/docs/`, `/..%2f.env` and `/supabase/migrations/0001_station.sql` return 404. Only `index.html`, `manifest.webmanifest`, `sw.js`, the icons and the `css js fonts vendor email` folders are served.
  - `/sw.js` contains the version hash and every served app file; changing one byte of any file changes the hash.
  - Every response has the CSP, `nosniff`, `Referrer-Policy: no-referrer` and `frame-ancestors 'none'`. The CSP has no `unsafe-inline` or `unsafe-eval` for scripts.
- [ ] **Step 2:** Run `bash scripts/test.sh static`. Expected: FAIL.
- [ ] **Step 3:** Implement. CSP: `default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`, plus `frame-src` listing Turnstile and the exact hosts in `Embed` (`js/gym.js`).
- [ ] **Step 4:** Save mammoth 1.13.1, xlsx 0.18.5 and pdfjs-dist 4.10.38 (with its worker) into `vendor/`, and the five font families as woff2 into `fonts/`, with their licences. Point the loaders and `@font-face` rules at them and remove the Google Fonts link.
- [ ] **Step 5:** `sw.js` ignores `/auth/`, `/api/`, `/config.json` and `/healthz`. Other requests stay network first, then cache.
- [ ] **Step 6:** Run server tests, then a browser test that opens a `.docx`, an `.xlsx` and a PDF bank statement import, and reloads with the network off. Expected: PASS with no CSP errors in the console.
- [ ] **Step 7:** Commit `feat: serve Station with Deno and local vendor files`.

### Task 3: Database tables and rules

**Files:** Create `supabase/migrations/0001_station.sql`, `tests/server/db_test.ts`. Modify `scripts/test.sh` to start Postgres, GoTrue, PostgREST, Storage and Mailpit on a private network with no published ports.

**Produces:**
- `records(user_id uuid, id text, data text, updated_at bigint, synced_at timestamptz, primary key (user_id, id))`
- `user_keys(user_id uuid primary key, wrapped text, key_version int, created_at timestamptz)`
- RPCs `file_bytes() returns bigint`, `delete_account() returns void`
- `hook_before_user_created(jsonb)`, `purge_unconfirmed()`
- Private storage bucket `files`; object names are `<user_id>/<random id>`

- [ ] **Step 1:** Write tests with users A and B and an anonymous caller, over PostgREST and Storage:
  - A can insert, read and update own records. A reading, inserting as, updating or deleting B's returns no rows or an error. Anonymous gets nothing from any table or RPC.
  - An upsert with a lower `updated_at` leaves the stored row unchanged; an equal or higher one replaces it. `synced_at` is always set by the server.
  - `user_keys`: owner can select and insert once. Update and delete are denied.
  - `data` over 6,000,000 characters is rejected (room for a 4 MB record after encryption and base64).
  - A can't list, read, write or delete under B's folder in the bucket.
  - With 50 users present, sign-up returns 403 `Station is full right now. New accounts are paused.`
  - A password set before confirmation doesn't work after confirmation.
  - `delete_account()` removes only the caller, and their rows with them.
- [ ] **Step 2:** Run `bash scripts/test.sh db`. Expected: FAIL.
- [ ] **Step 3:** Write the migration: idempotent, one transaction, forced RLS, revoke everything then grant the minimum. Adapt the account cap, purge and unproven-password trigger from HABIT//GAME's `0001` and `0002`. The stale-write guard is a `before update` trigger returning `null`.
- [ ] **Step 4:** Run the tests twice, applying the migration twice. Expected: PASS.
- [ ] **Step 5:** Commit `feat: Station database schema and access rules`.

### Task 4: Encryption and `/api`

**Files:** Create `server/crypto.ts`, `server/supabase.ts`, `server/records.ts`, `server/files.ts`, `tests/server/{crypto,api}_test.ts`. Modify `server/main.ts`.

**Consumes:** Task 2 `Config`, Task 3 tables and RPCs.

**Produces:**
- `wrapUserKey(raw: Uint8Array, userId: string, cfg: Config): Promise<{ wrapped: string; keyVersion: number }>` and `unwrapUserKey(wrapped: string, keyVersion: number, userId: string, cfg: Config): Promise<UserKey>`
- `interface UserKey { enc: CryptoKey; mac: CryptoKey }`, both derived from the raw key with HKDF
- `rowId(key: UserKey, col: string, id: string): Promise<string>`, HMAC-SHA-256 as base64url
- `seal(key: UserKey, aad: string, plain: Uint8Array): Promise<Uint8Array>` and `open(...)`, laid out as version byte, IV, ciphertext. `aad` is `<userId>|<rowId>` for records and `<userId>|file|<fileId>` for files.
- `GET /api/records?cursor=` → `{ records: Rec[], cursor: string, more: boolean, unreadable: number }`, 500 per page
- `POST /api/records` with `{ records: Rec[] }` (at most 200) → `{ saved: { col, id, updatedAt }[], rejected: { col, id, reason }[] }`
- `PUT | GET | DELETE /api/files/:id`; `GET /api/usage` → `{ fileBytes }`; `DELETE /api/account`
- Errors: `{ error: string, code: 'signed_out' | 'too_large' | 'quota' | 'bad_request' | 'unavailable' }` with 401, 413, 413, 400, 503

- [ ] **Step 1:** Write crypto tests: round trip; same input sealed twice differs; a wrong master key, flipped byte, or different user or row in `aad` throws; a key wrapped under version 1 still opens when version 2 is current.
- [ ] **Step 2:** Write API tests against the throwaway stack:
  - Push then pull returns the same records, including `deleted: true` ones and non-English text.
  - Pulling 1,200 records while 50 are being changed misses none.
  - A record with `updatedAt` one day ahead is saved, and reported in `saved`, as no later than server time plus 5 minutes; an edit from a correct clock 6 minutes later wins.
  - Two first pushes at the same moment for a new account end with one key, and all records readable.
  - B's token can't fetch A's file id. A damaged row counts in `unreadable` and the rest still load.
  - A 4 MB record saves; 4 MB + 1 is in `rejected` as `too_large` and the rest of the batch saves. A 25 MB file round-trips byte for byte; 25 MB + 1 is refused; passing 1 GB in total returns `quota`.
  - `pg_dumpall` output and the storage folder contain none of: the test phrase, its base64 form, a collection name, a file name.
  - A missing, expired or forged token returns 401 `signed_out`. Captured server logs contain no token and no test phrase.
  - Requests that change data are refused when `Origin` isn't `publicUrl`.
- [ ] **Step 3:** Run `bash scripts/test.sh crypto api`. Expected: FAIL.
- [ ] **Step 4:** Implement. The cursor is `<synced_at>~<id>`, ordered by both; a fresh poll steps back 5 seconds to catch late commits. Key creation is insert-ignore-conflict, then read back. The user id in the token is only trusted after a PostgREST or Storage call with that token succeeds. The server refuses to start if the master key is missing or isn't 32 bytes. Account deletion removes files first and stops if that fails.
- [ ] **Step 5:** Run the tests. Expected: PASS. Commit `feat: encrypted sync and file API`.

### Task 5: Sign-in pass-through and screens

**Files:** Create `server/auth_proxy.ts`, `js/account.js`, `css/account.css`, `email/confirm.html`, `email/recovery.html`, `tests/server/auth_proxy_test.ts`, `tests/browser/account.test.mjs`. Modify `index.html`, `server/main.ts`.

**Produces:**
- `Account.session(): { userId, email, access, refresh, exp } | null`
- `Account.token(force?: boolean): Promise<string>`; throws an error with `signedOut: true` when the sign-in has expired
- `Account.show(screen: 'signin' | 'signup' | 'code' | 'forgot' | 'newpass' | 'expired'): void`
- `Account.onSignedIn: (session) => Promise<void>`, set by Task 6

- [ ] **Step 1:** Write proxy tests. Allowed: `POST` `signup`, `verify`, `token`, `recover`, `resend`, `logout`; `GET` and `PUT` `user`; `GET` `authorize`, `callback`. Everything else is 404, including `/auth/v1/admin/users`, `/auth/v1/../../rest/v1/records`, `%2e%2e` and doubled slashes. Redirects pass through without being followed. `CF-Connecting-IP` is forwarded. Bodies over 64 KB are refused.
- [ ] **Step 2:** Write browser tests, with codes read from Mailpit: sign up → code → signed in; wrong code shows an error and allows another try; forgotten password → code → new password → signed in; a 9-character password is refused with the rule stated; reopening the page stays signed in; two tabs refreshing the token together both stay signed in.
- [ ] **Step 3:** Run both. Expected: FAIL.
- [ ] **Step 4:** Implement with GoTrue's plain HTTP endpoints, no SDK. Google uses PKCE. Token refresh runs under `navigator.locks`. Turnstile and the Google button appear only when `/config.json` enables them. Email templates follow HABIT//GAME's, with Station's name and `{{ .Token }}`.
- [ ] **Step 5:** The sign-up screen includes this text: "Your data is encrypted in storage. Station's server holds the key, so the person who runs it, Neeor, could technically read it. Other users can't."
- [ ] **Step 6:** Run the tests. Expected: PASS. Commit `feat: accounts`.

### Task 6: The browser as a cache

**Files:** Modify `js/core.js` (IDB, Store, Sync, Session, SaveStatus), `js/supa.js`, `js/files.js`, `js/record.js`, `js/boot.js`, `js/life.js`. Test: `tests/browser/sync.test.mjs`.

**Consumes:** `Account.*`, `/api/*`.

**Produces:**
- `IDB.use(userId: string): void` opens `station-<userId>`; `FileBlobs.use(userId)` opens `station-files-<userId>`
- `Local.get(k)`, `Local.set(k, v)`, `Local.remove(k)`: per-account browser settings under `station.u.<userId>.<k>`. Per-device settings stay at `station.theme` and `station.sidebar`.
- `Supa.sync(opts?: { announce?: boolean }): Promise<void>`, name kept so callers don't change
- `SignOut.run(): Promise<'done' | 'cancelled'>`

- [ ] **Step 1:** Write browser tests with two separate profiles:
  - An edit in one shows in the other after `sync()`; a deletion stays deleted; an offline edit arrives after reconnecting.
  - Dropping the connection during upload keeps unsent records pending; after reconnecting, each exists once.
  - Editing an item while its earlier version is uploading: the final text reaches the second profile.
  - A signs out and B signs in on the same browser: no `indexedDB.databases()` entry, `localStorage` key or page text from A remains, and B's account has no A records.
  - Signing out offline with pending edits offers Try again, Export a backup and Sign out anyway; Cancel keeps everything.
  - With two tabs open, signing out in one moves the other to sign-in, and A's database isn't recreated.
  - An expired sign-in keeps pending edits, and they upload after signing in again. B signing in instead sees "Another account has unsent changes on this device." and none of their content.
  - A signed-in page reloads and accepts edits with the network off.
- [ ] **Step 2:** Run `node --test tests/browser/sync.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Remove the claude.ai backend and the Supabase URL and key form. A pending mark is cleared only if the record's `updatedAt` still equals the one sent. Adopt the server's `updatedAt` when it was capped. Use a `BroadcastChannel('station')` for sign-out between tabs. Start-up order: session → open that account's store → first download if never synced → starter items if empty → draw.
- [ ] **Step 4:** Settings gets an Account card: email, last synced, file space used, unreadable items, Sync now, Sign out, Delete account (type the email to confirm).
- [ ] **Step 5:** Run the tests. Expected: PASS. Commit `feat: per-account cache and encrypted sync`.

### Task 7: Neutral content, add-ons, Station name

**Files:** Create `js/addons.js`, `tests/browser/content.test.mjs`. Modify `index.html`, `manifest.webmanifest`, `README.txt` → `README.md`, `js/{core,boot,life,home,research,writing,hard75,gym,islam,habits,calendar,ical}.js`, icons.

**Produces:**
- `Addons.list: { id: 'hard75' | 'islam' | 'gymRotation', label, desc, page?: string, install(): void }[]`
- `Addons.on(id): boolean`, `Addons.set(id, on: boolean): void`, stored in settings as `addons: string[]`

- [ ] **Step 1:** Write tests:
  - A fresh account shows no 75 Hard or Islam in the sidebar, More sheet, Home, Capture or area pickers.
  - Turning Islam on adds the section, zakat checklist and Qur'an reading habit. Turning it off hides them; on again brings them back with their data and no duplicates.
  - 75 Hard starts with the 6 classic tasks; the winter routine is offered as a template. The gym rotation fills an empty plan with 10 days and leaves a plan with entries alone.
  - Page text across `PAGES` matches none of `/Saahim|Life Hub|MSc|multiple sclerosis|MRI|Substack|Apple Calendar|claude\.ai/`.
  - The greeting uses the name given at sign-up, escaped; the time zone matches the browser's.
  - A backup from the original app (made in Task 1's setup, with a photo, a 75 Hard attempt and a deleted item) imports with the same record count and syncs to a second profile. Importing it turns on the add-ons its records use.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. Default name is empty. Sign-up ends with name, then add-ons. Remove the forced winter routine, Stretching habit and ten-day plan from start-up. Remove the Apple link, `ExtCal` and their panels; keep the `.ics` parser and the "Add to Google Calendar" link. Rewrite the Start Here, Settings and Privacy text to match what the app now does, including the spec's four "does not cover" points. The backup file is `station-backup-<date>.json`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit `feat: Station name, neutral content and add-ons`.

### Task 8: The look

**Files:** Create `css/themes.css`, `tests/browser/look.test.mjs`. Modify `css/base.css`, `css/account.css`, `js/theme-init.js`, `js/core.js` (shell, theme switch), and scripts with fixed colours (`charts`, `files`, `space`, `projects`, `calendar`, `time`, `finance`, `gym`, `hard75`, `hobbies`).

**Consumes:** HABIT//GAME's `src/styles.css` and `src/themes/themes.css` for token values and shape rules.

**Produces:** `html[data-theme="locked" | "mission"]`; `App.setTheme(t)` storing `station.theme`.

- [ ] **Step 1:** Write tests for every page, both themes, 390px and 1280px, with example data: no sideways page scroll; every visible text node at least 4.5:1 against its background (3:1 at 24px and up); every button has a visible focus outline; tap targets on phones at least 40px. In `locked`, computed text, background and border colours are all grey (largest channel difference ≤ 6), except user-picked project colours and photos.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Map the app's existing token names (`--bg`, `--surface`, `--accent`, `--t-*`, `--c1`…`--c6`, `--seq-*`) onto HABIT//GAME's values in both themes. Replace fixed colours in the scripts with tokens. Remove the light theme.
- [ ] **Step 4:** Add the shape rules: condensed capital page titles and brand, monospace numbers, letter-spaced small labels, 2px corners in `locked`, solid white "done" rows with black text, double borders for errors and warnings. Charts and pills in `locked` use HABIT//GAME's fill patterns or a text label.
- [ ] **Step 5:** Screenshot every page in both themes at both widths, look at each, and fix what reads badly. Include sign-in screens, an open task, a dialog, a toast and empty states.
- [ ] **Step 6:** Draw the new Station icon (SVG plus 180, 192 and 512 PNGs). Run the tests. Expected: PASS. Commit `feat: Locked In and Mission Control themes`.

### Task 9: Put it online

**Files:** Create `deploy/compose.yaml`, `DEPLOY.md`. On the server: `~/docker-stacks/stacks/supabase-station/`, `~/docker-stacks/stacks/station/`. Modify `~/docker-stacks/scripts/backup-supabase.sh`.

- [ ] **Step 1:** Back up `backup-supabase.sh` and `stacks/tools/compose.yaml` beside themselves. Run `new-supabase.sh station https://station.neeorlab.dev station.neeorlab.dev`.
- [ ] **Step 2:** In the new stack's `docker-compose.local.yml`: enable `storage` as `supabase-station-storage`, without its imgproxy dependency and with `ENABLE_IMAGE_TRANSFORMATION: "false"`, data in `/mnt/storage/data/supabase-station/storage`. Put the gateway behind the `full` profile and stop it, since nothing uses it. Add network `station-net` to `auth`, `rest` and `storage`. Set the sign-up hook, code email templates, `GOTRUE_RATE_LIMIT_HEADER: CF-Connecting-IP`, and the Turnstile and Google variables as in HABIT//GAME's stack.
- [ ] **Step 3:** In `.env`: auto-confirm off, `DISABLE_SIGNUP=true`, sender name Station. Copy the `SMTP_*` values from HABIT//GAME's `.env` with a script that prints only variable names.
- [ ] **Step 4:** Apply the migration. Create the `station` stack from `deploy/compose.yaml`, modelled on Jellytime's (read-only, no capabilities, `mem_limit: 512m`, networks `station-net` and `coolify`, Traefik rule `Host(station.neeorlab.dev)`). Generate `STATION_MASTER_KEY_1` into its `.env` with mode 600.
- [ ] **Step 5:** Extend the backup script to archive `supabase-station`'s storage folder too. Run it with `BACKUP_DEST` set to a scratch folder. Confirm the new dump and archive are complete, and that neither contains the master key.
- [ ] **Step 6:** **Neeor does these:** save the master key in a password manager (the command to run is in `DEPLOY.md`); add the hostname to Turnstile; create the Google client. Secrets go in with a hidden-input script, like `set-resend-smtp.sh`.
- [ ] **Step 7:** Check from the public address: `/healthz` is 200; `/rest/v1/`, `/storage/v1/` and `/auth/v1/admin/users` are 404; the app loads with no console errors; other sites still answer as before.
- [ ] **Step 8:** Only with Turnstile working, set `DISABLE_SIGNUP=false`. Sign up with Neeor's address, with Neeor entering the code, and test a password reset. If Turnstile isn't ready, create only Neeor's account from the server and use the reset email to set its password.
- [ ] **Step 9:** **Neeor on the iPhone:** add to the home screen, sign in, make an edit, see it on the laptop, then open and edit in airplane mode. Try Google sign-in from the installed app.
- [ ] **Step 10:** Add Station to the table in `~/docker-stacks/README.md`. Commit `feat: deployment`.

## Rollback

`docker compose down` in the `station` stack takes the site offline without touching data. The old app remains at commit `911396e`. The database stack is never deleted as part of a rollback.
