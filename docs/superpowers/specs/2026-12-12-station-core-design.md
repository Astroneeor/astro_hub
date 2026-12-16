# Station: the core (accounts, encryption, new look)

Status: **direction confirmed by Neeor 2026-12-12** (server-held key). Build starts after the plan is approved.
Lines marked **[call]** are the builder's proposals, not things Neeor asked for.

## Intent

Turn Saahim's Life Hub into Neeor's own app, **Station**, at `station.neeorlab.dev`. It keeps every
section of the app, looks like HABIT//GAME, stores its data in a Supabase on Neeor's own machine,
and works on an iPhone from the home screen. Friends can make accounts too. Accounts can't see each
other, and what is stored in the database is encrypted with a key kept outside it.

This is the first of four jobs. Each later one gets its own design:

1. **The core** (this document).
2. Google Calendar, two-way.
3. Links to Neeor's other apps: Actual Budget into Finances first, then HABIT//GAME into Habits.
4. Email notifications. Parked.

## Decided by Neeor

- Name and address: Station, `station.neeorlab.dev`.
- Keep all existing features. Keep the project simple.
- Split the single file into normal files. No page framework. Interested in Deno.
- Supabase runs locally. Login is needed, and friends can sign up.
- Stored data is encrypted, and Station's server holds the key, like Gmail. Email can always restore
  access, and Neeor could technically read people's data. People are told this.
- Sign in with Google.
- The browser is a cache, not where the data lives.
- Email confirmation and password resets go through the Resend account the other apps use.
- Saahim's personal details become neutral. More personalization comes later.
- 75 Hard, Islam and Saahim's starter content become add-ons people can turn on.
- Station gets its own new Supabase, separate from the others, like HABIT//GAME has.
- Google Calendar, not Apple Calendar.

## Goals

1. An edit on the phone shows up on the laptop, and the other way round.
2. One account can never read, change or receive another account's data, even on a shared browser.
3. A leaked database, storage folder or backup shows no names, notes, amounts, dates or file contents.
4. The installed app opens and accepts edits offline, then syncs.
5. No unsynced edit is thrown away without a clear warning.

## Non-goals

End-to-end encryption, Google Calendar, email, links to other apps, AI/MCP access, sharing between
accounts, Discord sign-in, changing an account's email address, live push between open devices
(the app keeps checking every minute and when opened).

## Anti-goals

- A friend's data ending up in Neeor's account, or the reverse.
- An expired sign-in wiping edits that had not been sent yet.
- Claiming more privacy than there is (see "What encryption does not cover").
- Turning this into a rewrite. Sections keep working the way they do now.

## Approaches

**A. Split into normal files, no build step, small Deno server. Chosen.** The file is already 26
scripts pasted together with their names still marked, so this mostly undoes the pasting. Easy to
change later. Cost: Saahim's future updates have to be brought over by hand.

**B. Keep the single `index.html`.** Closest to Saahim's version, but the restyle would conflict with
his updates anyway, and Google needs a server either way.

**C. Rebuild in TypeScript like HABIT//GAME, or in Next.js.** Cleanest in the long run, but it
rewrites thousands of working lines. Next's main strength is rendering pages on the server, which an
app that must open offline doesn't need.

**Why no framework:** the page already draws itself from a local copy of the data. **Why Deno:** the
server needs only a few hundred lines, and Deno brings the web server, tests and formatting in one
tool, with no `package.json` or build setup. Deno is not installed on the machine; everything runs
through its Docker image (checked: 2.9.9 works), so nothing has to be installed.

## How it fits together

```
iPhone / laptop
   |  https://station.neeorlab.dev   (Cloudflare tunnel, already covers *.neeorlab.dev)
coolify-proxy (Traefik, by container label, as Jellytime does)
   |
station  (Deno)  -- sends the app's files and security headers
   |             -- passes sign-in requests (/auth/v1) through to Supabase
   |             -- /api: syncs records and files, encrypting and decrypting them
supabase-station  (db, auth, rest, storage; nothing public, gateway not needed)
```

- **One address for everything.** The browser only talks to `station.neeorlab.dev`, so there is no
  second public hostname and no cross-site setup.
- Only the specific sign-in paths the app uses are passed through, checked after the path is
  normalized. The database and storage are never reachable from outside; the app goes through `/api`.
- The server reaches the database with the signed-in person's own token, so the database's access rules
  still apply even if the server code has a mistake. It does not hold Supabase's admin key.
- It forwards Cloudflare's client IP for login limits, and logs no request bodies or tokens.

### Files

```
index.html              page skeleton only
css/                    base styles, themes
js/                     the 26 scripts under their existing names, loaded in the same order,
                        plus account.js (sign-in screens)
fonts/  vendor/         fonts and libraries kept locally
server/                 Deno server
supabase/migrations/    database setup
deploy/compose.yaml     copy of the stack that lives in ~/docker-stacks/stacks/station
tests/                  Deno tests
```

- **[call]** Scripts stay ordinary scripts that share one scope, not modules. Converting them would
  touch nearly every line for no visible gain.
- The split is its own step: the app must look and behave the same before anything else changes.
- The claude.ai storage code in `core.js` is removed. Supabase is the only backend.
- **[call]** The libraries that open Word, Excel and PDF files load from a public CDN today. They move
  into `vendor/`, because any outside script on the page could read someone's data. Fonts move local
  for the same reason. Scripts may only load from Station itself and Cloudflare's bot check. Outside
  images and the Gym video embeds still work.
- The offline file list and its version are generated by the server from the actual files, so adding
  a file can't silently break offline use. Sign-in and `/api` responses are never stored by the service worker.

## Accounts

- Email and password, or Sign in with Google. The same verified email leads to the same account.
- An emailed 6-digit code confirms an address or resets a password. A link would open Safari instead
  of the installed app.
- **[call]** Passwords are at least 10 characters.
- Sign-up has Cloudflare Turnstile and an account limit, as in HABIT//GAME. **[call]** The limit is 50.
- A password stored before the email is confirmed is dropped on confirmation, as in HABIT//GAME, so
  nobody can claim someone else's address in advance.
- **Sign-up flow:** email and password, then the code (or Google) -> your name -> pick add-ons -> Home.
- On some iPhones, returning from Google may land in Safari instead of the installed app. This is
  tested on a real phone; email and password is the fallback.
- People can delete their account, which removes their files, records and key.

## Encryption

Done by the Station server, with Deno's built-in cryptography. The browser needs no encryption code.

- A **master key** lives only in the `station` stack's `.env`. It is never stored in the database, the
  repo or the nightly database backup.
- Each account has its own random 256-bit key, stored in the database locked by the master key.
  Deleting the account deletes its key, which also makes its leftovers in the live database useless.
- Records and files use AES-256-GCM with a fresh random IV each time. Each is bound to its account and
  row, so rows can't be swapped around unnoticed.
- The master key has a version number so it can be replaced later.
- **If the master key is lost, everyone's data is unreadable.** Neeor keeps a copy in a password
  manager, and setup isn't finished until that is done.

### What encryption does not cover

The Privacy card and sign-up screen say this in plain words:

- Neeor runs the server, so Neeor could technically read what people store.
- Someone who took over the whole machine would get both the data and the key.
- The database itself still shows email addresses, how many items there are, their sizes and when they
  change.
- The local copy on a signed-in device is not separately encrypted. The phone's own lock protects it.

## Data and sync

Two tables, each locked to its owner by row-level security:

| Table | Contents |
|---|---|
| `records` | owner, scrambled id, encrypted record, changed time, synced time |
| `user_keys` | owner, the account's locked key, master key version |

- Item ids and types are scrambled with a keyed hash. They can't be stored as they are, because some
  contain real information, like a budget category or a date.
- The existing sync stays: download, newest edit wins, upload. Deletions are kept as encrypted
  records so other devices hear about them. The database refuses to replace a newer record with an older one.
- Attachments go into a private storage bucket, encrypted, under random names. The 25 MB limit stays.
- **[call]** Each account gets 1 GB of files, and one record can be at most 4 MB.
- If a record can't be decrypted, it is skipped and reported in Settings. It is never overwritten.

## The browser as a cache

- You have to be signed in. There is no account-free mode.
- Each account has its own local store, named by account, so two people can't mix on one browser.
- Signing out sends anything pending, then deletes that account's records, files, calendar cache,
  and drafts from the browser. If something can't be sent, the app says what and offers: try
  again, export a backup, or sign out anyway.
- An **expired** sign-in is not a sign-out. It asks the person to sign in again and keeps everything. If someone
  else signs in instead, they are told another account has unsent changes here and can't see them.
- New accounts get starter items only after the first download shows the account is empty.

## The look

Both HABIT//GAME themes, carried over as design tokens, with small style changes where shape matters, plus
the app's original look (added 2026-12-12 at Neeor's request):

- **Locked In**: near-black, no colour, heavy condensed capitals for the one big title on a page, the system sans
  for everything else (numbers use its tabular figures), 2px corners. Done is solid white with black text.
- **Life Hub** (default): the original warm paper and sage with serif titles, in light and dark. Same hues, with the
  palest text colours shifted until they meet the contrast rule below.
  Type is two families: Newsreader for headings and titles (and the italic intention line), Instrument Sans for
  everything else, numbers included, with tabular figures.
  It can also take one to three picked colours (added 2026-12-16; Mission Control was removed the same day, and a
  device that had it opens in Life Hub, the default for new devices). They are picked on a dotted pad like Zen
  browser's: the big dot is the main colour (angle = hue, distance from the middle = strength) and up to two smaller
  dots sit at a harmony angle from it at the same distance (opposite, neighbour, split, neighbours, triad, or free).
  The gradient leads with the main colour and shows through the sidebar and bars; the main colour sets the accent.
  Grain goes from none to strong. Picked colours stay light (or dark) enough that every text colour on the page,
  grain specks included, keeps 4.5:1, and the accent is chosen to keep 4.5:1 on every background it sits on.
- Type rule for both themes (2026-12-16, to make the app feel cohesive): at most two families, hierarchy from size
  and weight, monospace only for code. A note's own font choice (serif, mono, rounded, handwriting) is the
  writer's and is left alone.
- The theme is set per device. Life Hub also offers Light / Dark / System; Locked In is dark only. It is chosen in Settings → Appearance.

```
+--------------+-------------------------------------------------+
| STATION      |  HOME                    synced   [+ CAPTURE]   |
|              +-------------------------------------------------+
| ▌HOME        |  SAT 12 DEC 2026                                |
|  TASKS       |  GOOD AFTERNOON, NEEOR        0/1   0/5   0/6   |
|  PROJECTS    |  What would make today good?  TASKS HABITS MOVE |
|  CALENDAR    +-----------------------------+-------------------+
|  ...         |  TODAY                      |  CHECK-IN         |
| LIFE AREAS   |  [ ] Renew library card     |  ███ Movement ███ |
|  FINANCES    |  ███ Call the bank ████████ |  [ ] Reading      |
+--------------+-----------------------------+-------------------+
```

- Layout, navigation and taps stay as they are: sidebar on desktop, bottom bar on phones.
- Many places use fixed colours instead of tokens (area pills, charts, file types, project dots).
  These are converted too. In Locked In, anything told apart by colour also gets a shape, pattern or
  label. Errors use words and weight. Colours people pick for their own projects stay.
- Text contrast meets WCAG AA in every theme. Reduced motion is respected.
- Every section is checked at 390px and 1280px in every theme.
- New icon, app name, page titles and backup file name.

## Making it neutral

- The name is asked at sign-up. The time zone comes from the device. Both can be changed in Settings.
- "MSc & Research" becomes "Research", "Substack & Writing" becomes "Writing", and the MRI/MS text
  and examples go.
- Starter habits are generic, and the gym plan starts empty.

## Add-ons

Optional parts that are off for new accounts. People pick them at sign-up or later in Settings, on an
Add-ons card. This builds on the app's existing show/hide setting for sections. Turning one off hides
it and keeps its data.

- **75 Hard:** the section, starting with the classic list. Saahim's winter morning and night routine is
  an optional template inside it.
- **Islam:** the section with its Qur'an and zakat tools, plus the Qur'an reading starter habit.
- **10-day gym rotation:** Saahim's plan, added to Gym as a starting template. It only fills an empty plan.

Add-ons are part of the app's own code, not something outsiders can upload.

## Calendar until job 2

Added back on 2026-12-16 at Neeor's request, rebuilt on Station's own server (server/calendar.ts,
js/applecal.js):

- **Station → Apple Calendar:** a private link, `/cal/<43-character link>.ics`, that calendar apps
  subscribe to. Any signed-in device with the link on sends a fresh calendar file a few seconds after
  calendar changes. The server stores it locked with a key made from the link and finds it by a hash of
  the link, so the database and backups can't read it without the link. `anon` may call only
  `calendar_feed(hash)`. One link per account; a new link stops the old one, and a device that still has
  the old link can't bring it back. Notes stay out unless ticked. Read-only in Apple Calendar.
- **Apple Calendar → Station:** shared (public) calendar links from iCloud, Google Calendar and Outlook,
  fetched by the server for a signed-in person, from those sites only, redirects checked each time,
  5 MB at most. Shown read-only and dashed; descriptions aren't kept; never put into the link above.

Two-way editing is still job 2 (Google Calendar).

## Setup on the server

- `new-supabase.sh station` creates the database stack. It adds the containers to Watchtower's skip
  list and restarts Watchtower. Storage is then added without image processing.
- The auth service's public address is set to `https://station.neeorlab.dev`, auto-confirm is turned off, and
  the Resend settings are copied from the HABIT//GAME stack without being displayed. Sender name:
  Station.
- A `station` stack runs the Deno container, read-only and with limited rights, like Jellytime.
- The nightly backup picks up the new database by itself, but only saves uploaded files for the main
  Supabase. `backup-supabase.sh` gets extended to include Station's.
- No other stack's containers or data are touched.

**Needed from Neeor** (secrets go straight into the `.env`, never into chat):

1. `station.neeorlab.dev` added to a Turnstile widget in Cloudflare, and its two keys. Until then,
   sign-up stays closed to the public.
2. A Google OAuth client for Station with the return address
   `https://station.neeorlab.dev/auth/v1/callback`. **[call]** A separate Google project from
   HABIT//GAME's, because the calendar job adds an "unverified app" screen that HABIT//GAME shouldn't get.
3. A copy of the master key saved in a password manager.

## Checks before it counts as done

- Encryption: round trip, wrong master key, tampering, swapped rows, two devices creating a key at once.
- Database, against a throwaway copy: account A can't read, write or overwrite anything of account B's,
  and a signed-out visitor can do nothing.
- A known phrase saved in a note and a file can't be found in the database dump or storage folder.
- Two browsers: edits travel both ways, offline edits arrive later, deletions stay deleted.
- Shared browser: after A signs out and B signs in, nothing of A's is on screen, in storage, or in B's
  account.
- Expired sign-in keeps unsent edits.
- The real address sends a confirmation and a reset email that work.
- Neeor installs it on a real iPhone, signs in, and opens it in airplane mode.

## Order of work

1. Split the file with no visible change, and serve it with Deno.
2. Database stack, tables and access rules.
3. Server encryption and sync, accounts, and the cache rules.
4. Neutral text and the Station name.
5. The look.
6. Put it online, then test on the phone.

## Left to the builder

Exact file layout inside `css/` and `server/`, wording of small messages, how ids are formatted, the
new icon, and which fixed colours map to which tokens.
