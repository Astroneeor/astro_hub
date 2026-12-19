/** For the /v1 and /mcp tests: an account with a key and some records. */
import assert from 'node:assert/strict';
import { env, makeUser, type User } from './stack.ts';
import { testApp } from './util.ts';

export const app = await testApp({
  authUrl: env('AUTH_URL'),
  restUrl: env('REST_URL'),
  storageUrl: env('STORAGE_URL'),
  assistantUsers: ['all'],
});
const ORIGIN = 'https://station.test';
export const asApp = (u: User, method: string, path: string, body?: unknown) =>
  app('/api' + path, {
    method,
    headers: { origin: ORIGIN, authorization: 'Bearer ' + u.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

let clock = Date.now() - 100_000;
export async function save(u: User, ...list: Record<string, unknown>[]) {
  const records = list.map((r) => ({ createdAt: clock, ...r, updatedAt: ++clock }));
  const r = await asApp(u, 'POST', '/records', { records });
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).rejected, []);
}
export async function newKey(
  u: User,
  sections = ['projects', 'tasks', 'notes'],
  write = false,
): Promise<{ id: string; key: string }> {
  const r = await asApp(u, 'POST', '/connections', { name: 'test', sections, write, days: 30 });
  assert.equal(r.status, 201);
  return await r.json();
}
export async function person() {
  const u = await makeUser();
  await save(
    u,
    { col: 'singles', id: 'settings', tz: 'America/Edmonton', name: 'quietcollection name' },
    { col: 'projects', id: 'p1', name: 'zebra-lantern Garden', status: 'Active' },
    { col: 'tasks', id: 't1', title: 'zebra-lantern seeds', status: 'Next', priority: 'High', projectId: 'p1' },
    { col: 'notes', id: 'n1', title: 'zebra-lantern soil', type: 'Idea', projectId: 'p1', content: 'Clay.' },
    { col: 'notes', id: 'n2', title: 'private-filename diary', type: 'Journal', content: 'Dear diary' },
    { col: 'transactions', id: 'x1', description: 'private-filename rent', amount: 900 },
  );
  return u;
}
