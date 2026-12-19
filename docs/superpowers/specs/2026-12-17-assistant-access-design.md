# Assistant access: design

Status: approved by Neeor on 2026-12-17. Part 1 is built but not deployed (see the plan in `docs/superpowers/plans/`).

## Intent

Let people connect an AI assistant (Littlebird, Instinct, a local Qwen) or their own scripts to their Station, and
choose exactly what it can see. Projects come first; finances matter too, especially with a local model. It is a
feature for every Station user, not only Neeor.

## Goals

1. Someone who isn't technical can connect an assistant by pasting one link and approving it in the browser.
2. Local models and scripts can connect with an access key.
3. A connection reaches only the sections its owner ticked, and can be turned off at once.
4. Totals, progress and repeating dates match what the app shows.
5. Access is off until a person turns it on. Nothing changes for anyone else.

## Non-goals

Running a model inside Station, deleting through the API, attachments and photos, changing account settings, live
push, webhooks. Opening sign-ups or raising the 50-account limit is a separate decision.

## Anti-goals

- A connection that can read a section its owner didn't tick.
- An assistant quietly losing an edit someone made in the app.
- A leaked database that reveals keys, section names or contents.

## Approaches

| Approach | Trade-off |
|---|---|
| **A. MCP and a regular API sharing one core (picked)** | Works for assistants, scripts and phone shortcuts. A little more to test. |
| B. MCP only | Smaller, but awkward for scripts and shortcuts. |
| C. A bridge on each person's computer | Server barely changes, but hard to set up, and off when the computer is. |

Neeor picked A because it suits public use best.

For browser sign-in (OAuth):

| Approach | Trade-off |
|---|---|
| **Station issues its own connections (proposed)** | One permission system for keys and OAuth, with per-section limits. More code to get right. |
| Supabase's OAuth server | Less code, but its documented scopes cover identity only (`openid`, `email`, `profile`, `phone`), and its tokens are ordinary sign-ins, so they could also reach `/api`. |

## Pipeline

```
assistant --> /mcp ----+
                       +--> check connection --> load allowed sections --> filter, total --> answer
script -----> /v1/... -+
```

`/mcp` and `/v1` are thin layers over the same functions. `/api` stays for the app only and never accepts these keys.

## Connections

One connection = name, sections, read-only or read and write, created, last used, optional expiry.

- **Access key:** random 32 bytes, prefix `stn_`, shown once. The database keeps only its SHA-256 hash.
- **OAuth:** authorization code with PKCE (S256), short-lived access tokens, rotating refresh tokens, exact redirect
  matching, and protected resource metadata, as the current MCP spec requires. Client ID Metadata Documents come
  first; dynamic registration only if an assistant we want needs it.
- **Consent page:** shows the app's name and web address, section checkboxes and the read/write choice. Finances,
  journal notes, body measurements and Islam start unticked.
- **Turning off** a connection ends its key and all its tokens immediately. Deleting the account removes them all.

### Database

A new migration adds `connections` and the tables OAuth needs, with row level security like the existing tables.

- A connection has no Supabase sign-in, so reading goes through narrow database functions that take the token hash and
  return only that account's rows. This follows the existing calendar link.
- The name and section list are encrypted with the account's key. Whether it may write is stored openly, so the
  database itself refuses writes from a read-only connection.
- **Section limits are enforced by Station's server only.** The database can't tell sections apart, because their names
  are encrypted. One function applies the limit, before any endpoint sees a record.

## Read endpoints (`/v1`)

| Endpoint | Returns | Section |
|---|---|---|
| `GET /overview` | Today's tasks and events, overdue, stale projects | each part needs its own section |
| `GET /projects?status=` | Status, progress, next action, target date, last touched | projects |
| `GET /projects/:id` | Adds its tasks, notes, links, papers and experiments | projects, plus each linked section |
| `GET /tasks?project=&status=&due_before=&planned=` | Tasks | tasks |
| `GET /notes?project=&type=`, `GET /notes/:id` | List; one note as Markdown | notes |
| `GET /calendar?from=&to=` | Events with repeats worked out, at most 1 year | calendar |
| `GET /finance/summary?month=` | Income, spending, net, budget against actual | finances |
| `GET /finance/transactions?from=&to=&category=` | Transactions | finances |
| `GET /finance/bills?days=` | Upcoming bills | finances |
| `GET /search?q=` | Matches with type, id, title and a short excerpt | all ticked sections |
| `GET /sections/:name` | Goals, research, writing, habits, gym, food, hobbies, Islam | that section |

- Lists return 50 items by default, 200 at most, with a cursor.
- Linked items in a section that isn't ticked are left out, and the answer says which section was left out.
- "Today" uses the time zone in the person's settings.
- Each section returns a listed set of fields, never the raw record. A new field stays private until it is added.
- Journal notes are a separate tick from other notes.
- Notes written on the Islam page belong to the Islam section, so they stay private until part 3 adds that tick.

## Write endpoints

Built for projects, tasks and notes (`server/edits.ts`): `POST /projects` (with first tasks), `PATCH /projects/:id`,
`POST /tasks` (one or up to 50), `PATCH /tasks/:id`, `POST /tasks/:id/complete`, `POST /notes`,
`POST /notes/:id/append`. Creating projects was added to help people set up. Transactions wait for part 3.

- Values are checked against the app's own options, and the app's save rules apply (for example, a done task gets a
  completion time, and completing a repeating task completes one date).
- An edit changes only the fields it names. The database saves it only over the version the server read; if that
  changed meanwhile, the server does the edit again on the newest one, and answers `409` after four tries.
- Adding something that is already there (an open task with the same title, project and day; a project with the same
  name; an identical note) returns the existing one, so a retry adds nothing. This replaces idempotency keys.
- Writing in tasks and notes is added to, never replaced.
- The app shows "Added by" or "Edited by" with the connection's name. "Edited by" goes once the person changes the item.
  The old value of an edited field isn't kept.
- Known limit: Station keeps the newest version of a whole item. An older offline edit on a phone that syncs after an
  assistant's edit still loses. The app's sync rules aren't changed here.

## Protections

Checked against the OWASP MCP Security Cheat Sheet, the MCP security best practices (2026-07-28) and the OWASP API
Security Top 10 (API3, API4).

| Risk | What stops it |
|---|---|
| Code getting onto the page | Text is escaped before the few allowed tags are added; the app escapes the rest; the page's policy runs only Station's own scripts. A browser test fills every field with hostile text and opens every page |
| Hidden instructions in invisible characters | Removed from everything sent and everything returned (`server/clean.ts`) |
| Links that lie, pictures that leak | A link whose text names another site shows its real address; Markdown never becomes a picture |
| A key doing more than allowed | Read-only unless chosen, checked by the server and again by the database. Unknown fields are refused |
| A stolen or forgotten key | Only a hash is stored; a key that can edit must have an end date (90 days unless changed) |
| A runaway or tricked assistant | No delete; 500 changed items an hour for an account; 60 requests a minute for a key; marks on what it did |
| Text that stalls the server | Size limits, and patterns with bounded length |

Not solved, here or anywhere: an assistant can still be talked into a bad edit by visible text it reads. Keeping
"ask before each change" on in the assistant is the main defence.

## MCP tools

Few tools, because small local models choose badly from long lists: `get_overview`, `list_projects`, `get_project`,
`list_tasks`, `search`, `get_note`, `get_calendar`, `get_finance_summary`, `list_transactions`, `read_section`, then the
writes. A connection only sees tools it may use. Reads are marked read-only. Answers are compact JSON.

Text in notes or imported calendars can contain instructions aimed at an assistant. Station can't prevent that, so the
defaults limit the damage: read-only, few sections, no delete, and no tool that sends data elsewhere.

## Speed and limits

Because section names are encrypted, the server has to open every record to find the right ones. It keeps the allowed
kinds of records in memory for 5 minutes after use, refreshes them with the existing sync position, and caps the total
at 64 MB (the container has 512 MB). Photos and files are skipped and never cached. Nothing is written to disk.

Starting limits: 60 requests a minute per connection, 10 connections per account, and limits by address on failed keys
and OAuth. Logs hold the endpoint, status and time taken, never keys, contents or search words.

## In the app

Account gets a **Connected assistants** card: the link to paste, "Create access key", and the list with sections, last
used and "Turn off". Setup steps cover LM Studio first, then Littlebird and Instinct once tested.

The card says plainly: "A cloud assistant receives what you share with it. A local model keeps it on your computer."

The privacy page and terms need updating before release. They must say what a connected assistant receives, that its
own privacy policy then applies, and what Station stores about connections.

## Build order

1. **Core and keys:** migration, keys, section limits, overview, projects, tasks, notes, search, `/v1`, `/mcp`, the
   Account card. Test with Qwen in LM Studio.
2. **Browser sign-in:** OAuth and the consent page. Test with Littlebird and Instinct.
3. **Calendar, finances and other sections.**
4. **Writes.** Done for projects, tasks and notes, ahead of parts 2 and 3.
5. **Public release:** privacy page, terms, setup guide, security review.

Parts 1 to 4 stay behind a server setting, limited to Neeor's account, until part 5 is done.

## Tests

- Every endpoint and tool against every section: an unticked section never appears, including through search, overview
  and linked items.
- One account's key never reaches another's records. Off, expired and wrong keys all fail the same way.
- A read-only connection can't write, checked in the database as well as the server.
- Finance totals, project progress and repeats are compared with the app's own code on the same sample data.
- OAuth: wrong redirect, reused code, missing PKCE, reused refresh token.
- Edit conflicts and repeated `POST`s.
- The existing server and browser tests still pass.

## Still to confirm

- Which sign-in types Littlebird and Instinct accept for custom servers. Littlebird can take a custom server link;
  Instinct appears to. This decides whether dynamic registration is needed.
- The exact MCP version each client speaks. The current one (2026-07-28) drops the opening handshake, so Station speaks
  it and the three before it.

## Left to the builder

File layout, exact error wording, the MCP library or none, token lifetimes, and cache details within the cap.
