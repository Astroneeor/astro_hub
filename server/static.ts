/**
 * The app's own files. They are read into memory once, and a request can only name one of them exactly, so there is
 * no path to escape from.
 */
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
};
const ROOT_FILES = /^((index|privacy|terms)\.html|manifest\.webmanifest|sw\.js|icon[\w-]*\.(png|svg))$/;
const FOLDERS = ['js', 'css', 'fonts', 'vendor', 'email'];

interface Asset {
  body: Uint8Array<ArrayBuffer>;
  type: string;
  etag: string;
}
export interface Static {
  version: string;
  /** What the service worker keeps for offline use. */
  files: string[];
  serve(req: Request): Promise<Response>;
}

async function hash(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(d.slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function* walk(root: string, dir: string): AsyncGenerator<string> {
  for await (const e of Deno.readDir(`${root}/${dir}`)) {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory) yield* walk(root, path);
    else if (e.isFile) yield path;
  }
}

async function names(root: string): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(root)) if (e.isFile && ROOT_FILES.test(e.name)) out.push(e.name);
  for (const dir of FOLDERS) {
    try {
      for await (const p of walk(root, dir)) out.push(p);
    } catch (e) {
      if (!(e instanceof Deno.errors.NotFound)) throw e;
    }
  }
  return out.filter((p) => TYPES[p.split('.').pop()!]).sort();
}

export async function loadStatic(root: string): Promise<Static> {
  const assets = new Map<string, Asset>();
  for (const name of await names(root)) {
    const body = await Deno.readFile(`${root}/${name}`);
    assets.set('/' + name, { body, type: TYPES[name.split('.').pop()!], etag: `"${await hash(body)}"` });
  }
  const summary = [...assets].map(([p, a]) => p + a.etag).join('\n');
  const version = await hash(new TextEncoder().encode(summary));
  const files = [...assets.keys()].filter((p) => p !== '/sw.js' && !p.startsWith('/email/'));

  const sw = assets.get('/sw.js');
  if (sw) {
    const text = new TextDecoder().decode(sw.body)
      .replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files));
    sw.body = new TextEncoder().encode(text);
    sw.etag = `"${version}"`;
  }

  return {
    version,
    files,
    // deno-lint-ignore require-await
    async serve(req) {
      let path = new URL(req.url).pathname;
      if (path === '/') path = '/index.html';
      const asset = assets.get(path);
      if (!asset) return new Response('Not found', { status: 404 });
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
      }
      const headers = {
        'content-type': asset.type,
        // no-transform keeps Cloudflare from adding its own script to the page. Elsewhere it would turn off compression.
        'cache-control': path === '/index.html' ? 'no-cache, no-transform' : 'no-cache',
        // Without this Cloudflare tells browsers to keep scripts for hours, and an update arrives half old, half new.
        'cloudflare-cdn-cache-control': 'no-store',
        etag: asset.etag,
      };
      const known = req.headers.get('if-none-match')?.split(',').map((t) => t.trim().replace(/^W\//, ''));
      if (known?.includes(asset.etag)) return new Response(null, { status: 304, headers });
      return new Response(req.method === 'HEAD' ? null : asset.body, { headers });
    },
  };
}
