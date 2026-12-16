import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

export const ROOT = path.resolve(import.meta.dirname, '../..');

// Every page id the app registers.
export const PAGES = ['home', 'tasks', 'projects', 'calendar', 'time', 'files', 'finance', 'research', 'hobbies',
  'gym', 'hard75', 'food', 'habits', 'islam', 'writing', 'personal', 'goals', 'start', 'settings'];

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(os.homedir(), '.cache/ms-playwright');
  const found = fs.readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    .map((d) => path.join(base, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
  if (!found) throw new Error('No Chromium found. Set CHROME_PATH.');
  return found;
}

export const launch = () => chromium.launch({ executablePath: chromePath() });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

/** Plain static server for tests that don't need the real one. */
export async function serveDir(dir) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, rel === '/' ? 'index.html' : path.normalize(rel));
    if (!file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => server.close(ok)) };
}

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts }).toString();
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

/**
 * The real Station server in a throwaway container on a local port, with a throwaway Supabase and mailbox behind it
 * (scripts/test-stack.sh). `close()` removes everything.
 */
export async function startStation({ env = {}, stackEnv = {} } = {}) {
  const name = 'station-test-' + randomBytes(5).toString('hex'), port = await freePort(), url = `http://localhost:${port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'station-')), envFile = path.join(dir, 'env'), stack = path.join(ROOT, 'scripts/test-stack.sh');
  const close = async () => { try { sh(stack, ['down', name]); } finally { fs.rmSync(dir, { recursive: true, force: true }); } };
  try {
    sh(stack, ['up', name, envFile], { env: { ...process.env, PUBLIC_URL: url, PUBLISH_MAIL: '1', ...stackEnv } });
    const vars = { PUBLIC_URL: url, STATION_MASTER_KEY_1: randomBytes(32).toString('base64'), ...env };
    sh('docker', ['run', '-d', '--name', `${name}-app`, '--network', name, '-p', `127.0.0.1:${port}:8080`, '--env-file', envFile,
      ...Object.entries(vars).flatMap(([k, v]) => ['-e', `${k}=${v}`]), '-v', `${ROOT}:/app:ro`, '-w', '/app', 'denoland/deno:alpine-2.9.9',
      'run', '--no-prompt', '--allow-read=/app', '--allow-env', '--allow-net', 'server/main.ts']);
    for (let i = 0; ; i++) {
      try { if ((await fetch(url + '/healthz')).ok) break; } catch { /* starting */ }
      if (i > 100) throw new Error('Station did not start: ' + sh('docker', ['logs', `${name}-app`]));
      await new Promise((ok) => setTimeout(ok, 100));
    }
    const mailUrl = 'http://127.0.0.1:' + sh('docker', ['port', `${name}-mail`, '8025']).trim().split('\n')[0].split(':').pop();
    const sql = (q) => sh('docker', ['exec', `${name}-db`, 'psql', '-U', 'postgres', '-d', 'postgres', '-XqtA', '-v', 'ON_ERROR_STOP=1', '-c', q]).trim();
    const docker = (...a) => sh('docker', a);
    /** The newest 6-digit code sent to an address, waiting for it to arrive. `n` = how many emails to expect. */
    const code = async (email, n = 1) => {
      for (let i = 0; i < 100; i++) {
        const r = await (await fetch(`${mailUrl}/api/v1/search?query=${encodeURIComponent('to:' + email)}`)).json();
        if (r.messages.length >= n) {
          const m = await (await fetch(`${mailUrl}/api/v1/message/${r.messages[0].ID}`)).json();
          return { code: /\b(\d{6})\b/.exec(m.Text)[1], text: m.Text };
        }
        await new Promise((ok) => setTimeout(ok, 100));
      }
      throw new Error('no email for ' + email);
    };
    /** A confirmed account, made without the screens. */
    const account = async (email = `u${randomBytes(4).toString('hex')}@station.test`, password = 'correct horse 1') => {
      const post = (p, body, token) => fetch(`${url}/auth/v1/${p}`, { method: token ? 'PUT' : 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) });
      const up = await post('signup', { email, password }); if (!up.ok) throw new Error('signup ' + await up.text());
      const v = await post('verify', { type: 'signup', email, token: (await code(email)).code }); if (!v.ok) throw new Error('verify ' + await v.text());
      const s = await v.json(); const p = await post('user', { password }, s.access_token); if (!p.ok) throw new Error('password ' + await p.text());
      return { email, password, id: s.user.id };
    };
    return { url, name, sql, docker, code, account, close };
  } catch (e) { await close(); throw e; }
}

/** Waits for the app, answering the two set-up questions if this account hasn't been asked yet. */
export async function setUp(page, { name = 'Someone', addons = [] } = {}) {
  await page.waitForSelector('#content > *, #account[data-screen="name"]');
  if (await page.locator('#account[data-screen="name"]').count()) {
    await page.fill('#acName', name); await page.click('#acGo'); await page.waitForSelector('#content > *');
    // add-ons come from the library in Settings (tests/browser/library.test.mjs drives the real screen)
    if (addons.length) await page.evaluate((ids) => { ids.forEach((id) => Addons.set(id, true)); App.renderNav(); bump(); }, addons);
  }
}

/** Signs in through the real screen and waits for the app. */
export async function signIn(page, app, who, setup) {
  await page.goto(app.url); await page.fill('#acEmail', who.email); await page.fill('#acPass', who.password);
  await page.click('#acGo'); await setUp(page, setup);
}

/** Collects anything that should never show up in the console. */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}
