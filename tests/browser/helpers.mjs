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
