# Station

A personal dashboard for tasks, calendar, money, habits, gym, meals and notes. It runs at
`station.neeorlab.dev`, works offline, and installs to a phone's home screen (iPhone: Safari → Share → Add to
Home Screen). Grew out of Saahim's Life Hub.

- **The app** is plain HTML, CSS and JavaScript: `index.html`, `css/`, `js/`. No build step. The scripts share one
  scope and load in the order listed in `index.html`.
- **The server** (`server/`, Deno) serves those files, passes sign-in to Supabase, and encrypts everything before it
  is stored. The browser only keeps a copy.
- **The database** is its own Supabase: `supabase/migrations/`.
- **Assistants and scripts** can read chosen parts through `/mcp` and `/v1`, and add or edit if the key allows it, with a key
  made in Settings. They can't delete. Off unless the server turns it on (`DEPLOY.md`).
- **Optional parts** (75 Hard, Islam, a gym rotation) are listed in `js/addons.js` and start off.

## Tests

Both need Docker, and start and remove their own throwaway database and mailbox.

```
scripts/test.sh            # server
scripts/test-browser.sh    # the app in Chromium (needs Node)
```

Add names to run only some, e.g. `scripts/test-browser.sh content sync`.

The design is in `docs/superpowers/specs/`.
