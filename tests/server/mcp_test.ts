/** /mcp: both generations of the protocol, and the tools. */
import assert from 'node:assert/strict';
import { app, newKey, person } from './access.ts';
import { ready, sql } from './stack.ts';

await ready();
const opts = { sanitizeResources: false, sanitizeOps: false };
const logs: string[] = [];
for (const k of ['log', 'error', 'warn'] as const) console[k] = (...a: unknown[]) => void logs.push(a.join(' '));
const u = await person();

const MODERN = '2026-07-28';
const send = (key: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  app('/mcp', {
    method,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(key ? { authorization: 'Bearer ' + key } : {}),
      ...headers,
    },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
const rpc = (method: string, params?: unknown) => ({ jsonrpc: '2.0', id: 7, method, params });
const older = async (key: string, method: string, params?: unknown, version = '2025-06-18') => {
  const r = await send(key, rpc(method, params), { 'mcp-protocol-version': version });
  return { status: r.status, ...(await r.json()) };
};
const modern = async (
  key: string,
  method: string,
  params: Record<string, unknown> = {},
  headers = {},
  version = MODERN,
) => {
  const _meta = {
    'io.modelcontextprotocol/protocolVersion': version,
    'io.modelcontextprotocol/clientCapabilities': {},
  };
  const r = await send(key, rpc(method, { ...params, _meta }), {
    'mcp-protocol-version': version,
    'mcp-method': method,
    ...(method === 'tools/call' ? { 'mcp-name': String(params.name) } : {}),
    ...headers,
  });
  return { status: r.status, ...(await r.json()) };
};
const tool = async (key: string, name: string, args?: unknown) => {
  const { result } = await older(key, 'tools/call', { name, arguments: args });
  const text = result.content[0].text;
  return result.isError ? { error: text } : JSON.parse(text);
};
// deno-lint-ignore no-explicit-any
const names = (r: any) => r.result.tools.map((t: { name: string }) => t.name);
const ALL = ['get_overview', 'list_projects', 'get_project', 'list_tasks', 'search', 'get_note'];

Deno.test('an older client: handshake, list, call', opts, async () => {
  const { key } = await newKey(u);
  for (
    const [asked, given] of [['2025-06-18', '2025-06-18'], ['2025-03-26', '2025-03-26'], ['1999-01-01', '2025-11-25']]
  ) {
    // the first message comes before a version is agreed, so it has no version header
    const r = await send(
      key,
      rpc('initialize', { protocolVersion: asked, capabilities: {}, clientInfo: { name: 'x', version: '1' } }),
    );
    const { id, result } = await r.json();
    assert.deepEqual([id, result.protocolVersion, result.serverInfo.name], [7, given, 'station']);
    assert.ok(!r.headers.has('mcp-session-id'));
  }
  const note = await send(key, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepEqual([note.status, await note.text()], [202, '']);
  assert.deepEqual((await older(key, 'ping')).result, {});
  const list = await older(key, 'tools/list');
  assert.deepEqual(names(list), ALL);
  for (const t of list.result.tools) {
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.inputSchema.type, 'object');
  }
  assert.equal((await tool(key, 'get_project', { project: 'p1' })).name, 'zebra-lantern Garden');
  assert.equal((await older(key, 'nope')).error.code, -32601);
});

Deno.test('a current client: no handshake', opts, async () => {
  const { key } = await newKey(u);
  const found = await modern(key, 'server/discover');
  assert.equal(found.status, 200);
  assert.deepEqual(found.result.supportedVersions, [MODERN, '2025-11-25', '2025-06-18', '2025-03-26']);
  const list = await modern(key, 'tools/list');
  assert.deepEqual(names(list), ALL);
  for (const { result } of [found, list]) {
    assert.deepEqual([result.resultType, result.cacheScope, typeof result.ttlMs], ['complete', 'private', 'number']);
    assert.equal(result._meta['io.modelcontextprotocol/serverInfo'].name, 'station');
  }
  const called = await modern(key, 'tools/call', { name: 'get_overview', arguments: {} });
  assert.deepEqual([called.result.resultType, called.result.isError], ['complete', false]);
  assert.equal(JSON.parse(called.result.content[0].text).active_projects_total, 1);
  const gone = await modern(key, 'initialize');
  assert.deepEqual([gone.status, gone.error.code], [404, -32601]);
});

Deno.test('versions and headers that don’t fit are refused as the protocol says', opts, async () => {
  const { key } = await newKey(u);
  const bad = await modern(key, 'tools/list', {}, {}, '2099-01-01');
  assert.deepEqual([bad.status, bad.error.code, bad.error.data.requested], [400, -32022, '2099-01-01']);
  assert.ok(bad.error.data.supported.includes(MODERN));
  assert.deepEqual([(await older(key, 'tools/list', undefined, '1900-01-01')).error.code], [-32022]);
  const call = { name: 'get_overview' };
  for (
    const r of [
      await modern(key, 'tools/list', {}, { 'mcp-protocol-version': '2025-06-18' }),
      await modern(key, 'tools/list', {}, { 'mcp-method': 'tools/call' }),
      await modern(key, 'tools/call', call, { 'mcp-name': 'search' }),
      await older(key, 'tools/list', undefined, MODERN),
    ]
  ) assert.deepEqual([r.status, r.error.code, r.id], [400, -32020, 7]);
  const coded = await modern(key, 'tools/call', call, { 'mcp-name': `=?base64?${btoa('get_overview')}?=` });
  assert.equal(coded.status, 200);
});

Deno.test('a key sees and can use only the tools its sections allow', opts, async () => {
  const offers = async (...s: string[]) => names(await older((await newKey(u, s)).key, 'tools/list'));
  assert.deepEqual(await offers('tasks'), ['get_overview', 'list_tasks', 'search']);
  assert.deepEqual(await offers('projects'), ['get_overview', 'list_projects', 'get_project', 'search']);
  assert.deepEqual(await offers('journal'), ['search', 'get_note']);
  const { key } = await newKey(u, ['tasks']);
  assert.equal(
    (await older(key, 'tools/call', { name: 'get_project', arguments: { project: 'p1' } })).error.code,
    -32602,
  );
  assert.equal((await tool(key, 'search', { query: 'private-filename' })).total, 0);
});

Deno.test('tools forgive what small models get wrong, and explain the rest', opts, async () => {
  const { key } = await newKey(u);
  assert.equal((await tool(key, 'get_project', { project: 'garden' })).id, 'p1');
  assert.equal(
    (await tool(key, 'list_tasks', {
      project: 'zebra-lantern garden',
      status: 'OPEN',
      limit: '5',
      cursor: null,
      due_before: '',
    })).total,
    1,
  );
  assert.equal((await tool(key, 'list_tasks', { limit: 5 })).total, 1);
  assert.equal((await tool(key, 'get_overview')).active_projects_total, 1);
  assert.equal((await tool(key, 'get_note', { id: 'n1' })).markdown, 'Clay.');
  assert.match((await tool(key, 'get_project', {})).error, /needs project/);
  assert.match((await tool(key, 'list_tasks', { state: 'open' })).error, /only takes: project, status/);
  assert.match((await tool(key, 'list_tasks', { project: ['p1'] })).error, /must be text/);
  assert.match((await tool(key, 'list_tasks', [])).error, /object/);
  assert.match((await tool(key, 'get_project', { project: 'nope' })).error, /No project/);
  assert.match((await tool(key, 'get_note', { id: 'n2' })).error, /No note/);
});

Deno.test('the door: keys, websites, methods and broken messages', opts, async () => {
  const { key } = await newKey(u);
  const ping = rpc('ping');
  const status = async (r: Response) => (await r.body?.cancel(), r.status);
  for (const k of ['', u.token, 'stn_' + 'a'.repeat(43)]) {
    const r = await send(k, ping);
    assert.match(r.headers.get('www-authenticate') ?? '', /^Bearer/);
    assert.equal(await status(r), 401);
  }
  for (const origin of ['https://evil.test', 'http://localhost:3000', 'null']) {
    assert.equal(await status(await send(key, ping, { origin })), 403, origin);
  }
  assert.equal(await status(await send(key, ping, { origin: 'https://station.test' })), 200);
  for (const m of ['GET', 'DELETE']) assert.equal(await status(await send(key, '', {}, m)), 405, m);
  for (
    const [body, code] of [['{', -32700], ['[]', -32600], ['null', -32600], [
      '{"id":1,"method":"ping"}',
      -32600,
    ]] as const
  ) {
    const r = await send(key, body);
    assert.deepEqual([r.status, (await r.json()).error.code], [400, code], body);
  }
  assert.equal(await status(await send(key, 'x'.repeat(300 * 1024))), 413);
});

Deno.test('nothing private was logged', opts, async () => {
  const all = logs.join('\n');
  assert.match(all, /mcp tools\/call 200 \d+ms/);
  assert.ok(!/zebra|garden|private-filename|stn_|Bearer/i.test(all), 'log contains private data');
  await sql.end();
});
