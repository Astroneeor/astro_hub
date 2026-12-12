import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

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

/** The real Deno server in a throwaway container, on a random local port. Extra env goes in `env`. */
export async function startStation({ env = {}, network } = {}) {
  const { execFileSync } = await import('node:child_process');
  const { randomBytes } = await import('node:crypto');
  const name = `station-test-${randomBytes(5).toString('hex')}-app`;
  const vars = { AUTH_URL: 'http://auth.invalid', REST_URL: 'http://rest.invalid', STORAGE_URL: 'http://storage.invalid',
    PUBLIC_URL: 'http://localhost', STATION_MASTER_KEY_1: randomBytes(32).toString('base64'), ...env };
  execFileSync('docker', ['run', '-d', '--rm', '--name', name, ...(network ? ['--network', network] : []), '-p', '127.0.0.1::8080',
    ...Object.entries(vars).flatMap(([k, v]) => ['-e', `${k}=${v}`]), '-v', `${ROOT}:/app:ro`, '-w', '/app', 'denoland/deno:alpine-2.9.9',
    'run', '--no-prompt', '--allow-read=/app', '--allow-env', '--allow-net', 'server/main.ts'], { stdio: 'pipe' });
  const close = async () => { try { execFileSync('docker', ['rm', '-f', name], { stdio: 'ignore' }); } catch { /* already gone */ } };
  const port = execFileSync('docker', ['port', name, '8080']).toString().trim().split(':').pop();
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url + '/healthz')).ok) return { url, name, close }; } catch { /* starting */ }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  const logs = execFileSync('docker', ['logs', name]).toString(); await close();
  throw new Error('Station did not start: ' + logs);
}

/** Collects anything that should never show up in the console. */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}
