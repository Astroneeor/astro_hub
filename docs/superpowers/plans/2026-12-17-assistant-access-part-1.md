# Assistant access, part 1 (core and keys): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person makes an access key in Settings, and an assistant or script can then read the projects, tasks and notes it allows.

**Architecture:** `/v1` and `/mcp` are thin layers over the same view functions. Those functions only ever receive a `Library`, which is already cut down to the key's sections. The key reaches the database through two narrow functions that take its hash, like the calendar link.

**Tech Stack:** Deno 2.9.9 with no new packages, Postgres functions through PostgREST, plain browser JavaScript.

**Spec:** `docs/superpowers/specs/2026-12-17-assistant-access-design.md`

## Global Constraints

- Read-only. No write endpoint or write tool in this part.
- Sections offered: `projects`, `tasks`, `notes`, `journal`. Journal starts unticked; the others start ticked.
- Keys are `stn_` plus 32 random bytes in base64url, shown once. Only their SHA-256 hash is stored.
- Name and sections are stored encrypted with the account's key.
- `/api` never accepts these keys. `/v1` and `/mcp` never accept a normal sign-in.
- Off unless `ASSISTANT_USERS` is set: empty = off, `all`, or account ids separated by commas.
- 60 requests a minute per connection, 10 connections per account, 20 failed keys a minute per address.
- Cache: 5 minutes after last use, 64 MB in total, memory only.
- Lists: 50 items by default, 200 at most.
- Logs never hold keys, contents or search words.
- MCP versions: `2026-07-28` (no handshake), and `2025-11-25`, `2025-06-18`, `2025-03-26` (with `initialize`).

## Review Focus

1. A note changed from Idea to Journal after it was cached: it disappears for a key without `journal` (Task 2).
2. A key turned off while its data is cached: the next request fails (Task 2).
3. A local model passes a project's name where an id belongs: it still finds the project, or lists the possible ones (Task 4).
4. An account with no projects, tasks or notes: empty lists, not errors (Task 3).
5. Late evening in the person's time zone, already tomorrow in UTC: "today" is the person's day (Task 3).

## Files

| File | Job |
|---|---|
| `supabase/migrations/0002_connections.sql` | Table, limits, the two key functions |
| `server/connections.ts` | Make, list and turn off keys; check a key |
| `server/library.ts` | Load, filter and cache the records a key allows |
| `server/dates.ts` | Today in a time zone, repeating dates |
| `server/markdown.ts` | Note blocks to Markdown |
| `server/views.ts` | What each endpoint answers |
| `server/v1.ts`, `server/mcp.ts` | The two ways in |
| `js/connect.js` | The Connected assistants card |
| `tests/server/{connections,views,v1,mcp}_test.ts`, `tests/browser/connect.test.mjs` | Tests |

---

### Task 1: Keys

**Files:** Create the migration, `server/connections.ts`, `tests/server/connections_test.ts`. Modify `server/api.ts`, `server/config.ts`, `tests/server/util.ts`, `scripts/test.sh` (add `connections v1 mcp` to `NEEDS_STACK`), `scripts/test-stack.sh` (run every migration in order, twice).

**Interfaces, produces:**

```ts
export const SECTIONS = ['projects', 'tasks', 'notes', 'journal'] as const;
export type Section = typeof SECTIONS[number];
export interface Access {
  id: string; userId: string; key: UserKey; name: string; sections: Set<Section>;
  page(at: string, id: string): Promise<Row[]>; // Row = { id, data, synced_at, more }
}
export const assistantsOn = (cfg: Config, userId: string) => boolean;
export async function openAccess(req: Request, cfg: Config): Promise<Access>; // throws ApiError signed_out / slow_down
// Config gains: assistantUsers: string[]   (['all'] means everyone)
```

`GET /api/connections` → `{on, connections: [{id, name, sections, createdAt, lastUsedAt, expiresAt}]}`;
`POST /api/connections {name, sections, days?}` → `201` with the same fields plus `key`;
`DELETE /api/connections/:id` → `204`. When the feature is off for that account, the first answers `{on: false, connections: []}` and the others `404`.

Database: `connections(id, user_id, token_hash, sealed, can_write default false, created_at, last_used_at, expires_at)`,
with `connection_open(hash)` (also notes the last use, at most once a minute) and `connection_records(hash, after_at, after_id)`.
Both are callable by `anon` and return nothing for an unknown or expired hash.

- [ ] Write failing tests: make/list/turn off; the key and name aren't readable in the table; unknown, expired and turned-off keys get the same `401`; another account can't list or turn off a connection; the 11th is refused, also when made at the same moment; deleting the account removes them; feature off gives `404` and existing keys stop; a key fails on `/api/records`; the 21st failed key in a minute gets `429`.
- [ ] Run `scripts/test.sh connections`. Expect failures.
- [ ] Implement. Run again. Expect all to pass, and `scripts/test.sh db api calendar` still passing.

### Task 2: Library

**Files:** Create `server/library.ts`. Test in `tests/server/v1_test.ts` with Task 4, because it needs real stored records.

**Interfaces, consumes:** `Access`. **Produces:**

```ts
export interface Library { sections: Set<Section>; tz: string; projects: Rec[]; tasks: Rec[]; notes: Rec[] }
export function sectionOf(rec: Rec): Section | null; // the only place that decides this
export async function loadLibrary(a: Access): Promise<Library>;
export function forget(connectionId: string): void;
```

Decisions: deleted, unticked and unknown records are dropped before anything is cached. A refresh starts 5 seconds before
the last position, as sync does. The time zone is the only thing read from settings. One load at a time per connection,
three in total. An account too big for the cache is served without being cached.

- [ ] Implement with Task 4's tests: an edit shows on the next request; a deleted item and a note turned into a journal entry disappear; a turned-off key fails even when cached.

### Task 3: Views, dates and Markdown

**Files:** Create `server/dates.ts`, `server/markdown.ts`, `server/views.ts`, `tests/server/views_test.ts`.

**Interfaces, consumes:** `Library`. **Produces:**

```ts
export function overview(l: Library, now?: Date): unknown;
export function listProjects(l: Library, q: { status?: string } & Paging): unknown;   // status default: all
export function getProject(l: Library, idOrName: string): unknown;
export function listTasks(l: Library, q: { project?: string; status?: string; due_before?: string; planned?: string } & Paging, now?: Date): unknown; // status default: open
export function listNotes(l: Library, q: { project?: string; type?: string } & Paging): unknown;
export function getNote(l: Library, id: string): unknown;
export function search(l: Library, q: { q: string } & Paging): unknown;
export interface Paging { limit?: number; cursor?: string }
export function toMarkdown(rec: Rec): string;
```

Each view lists its fields by hand. Parts missing because of an unticked section are named in `not_shared`.

- [ ] Write failing tests: for every combination of sections, no title or text from an unticked one appears in any view; overview, next action, progress and overdue match `js/tasks.js` run on the same sample data; `today` at 23:30 in Edmonton; empty library; every block type to Markdown; paging; unknown status or date gives `bad_request`.
- [ ] Run `scripts/test.sh views`. Expect failures. Implement. Expect all to pass.

### Task 4: `/v1` and `/mcp`

**Files:** Create `server/v1.ts`, `server/mcp.ts` and both tests. Modify `server/main.ts`.

**Interfaces, produces:** `handleV1(req, cfg)`, `handleMcp(req, cfg)`.

Tools: `get_overview`, `list_projects`, `get_project {project}`, `list_tasks`, `search {query}`, `get_note {id}`. A key
sees only the tools its sections allow. All are marked `readOnlyHint: true`.

- [ ] Write failing tests for `/v1`: each route; an unticked section gives `403`; `401` sends `WWW-Authenticate: Bearer`; a normal sign-in is refused; non-GET gives `405`; the 61st request in a minute gives `429`; nothing private in the logs; and the Task 2 list.
- [ ] Write failing tests for `/mcp`: the old handshake; the new no-handshake calls with `resultType`, `ttlMs` and `cacheScope: private`; `server/discover`; unknown version gives `400` and `-32022`; header and body mismatch gives `400`; unknown method gives `-32601`; notification gives `202`; GET gives `405`; another website's `Origin` gives `403`; a project by name; a bad argument comes back as a tool error, not a crash.
- [ ] Run `scripts/test.sh v1 mcp`. Expect failures. Implement. Expect all to pass.

### Task 5: The card in Settings

**Files:** Create `js/connect.js`, `tests/browser/connect.test.mjs`. Modify `index.html`, `js/life.js`.

The card shows only if `GET /api/connections` says `on`. "Create access key" asks for a name, sections and how long it
lasts, then shows the key once with Copy and the LM Studio settings. The list shows sections, last used and "Turn off".
Exact copy: "A cloud assistant receives what you share with it. A local model keeps it on your computer."

- [ ] Write failing browser tests: no card when off; make a key, use it on `/v1/projects`, turn it off, see `401`; Journal starts unticked; the key isn't shown again after closing.
- [ ] Run `scripts/test-browser.sh connect`. Expect failures. Implement. Expect all to pass.

### Task 6: Running it

**Files:** Modify `deploy/compose.yaml` (`ASSISTANT_USERS: ${ASSISTANT_USERS:-}`), `DEPLOY.md`, `README.md`.

- [ ] Document the migration, the setting, and the LM Studio settings.
- [ ] Run `scripts/test.sh` and `scripts/test-browser.sh` in full. Expect everything to pass.
- [ ] Deploying and turning it on for Neeor's account wait for Neeor's go-ahead.
