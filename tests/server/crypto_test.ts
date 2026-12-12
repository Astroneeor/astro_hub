import assert from 'node:assert/strict';
import { newUserKey, open, rowId, seal, unwrapUserKey, wrapUserKey } from '../../server/crypto.ts';
import { loadConfig } from '../../server/config.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const b64 = (n: number, len = 32) => btoa(String.fromCharCode(...new Uint8Array(len).fill(n)));
const BASE = {
  AUTH_URL: 'http://a:1',
  REST_URL: 'http://b:2/',
  STORAGE_URL: 'http://c:3',
  PUBLIC_URL: 'https://station.test/',
};
const config = (over: Record<string, string> = {}) => loadConfig({ ...BASE, STATION_MASTER_KEY_1: b64(1), ...over });
const U = 'user-a';

async function key(user = U) {
  const cfg = await config();
  const w = await wrapUserKey(newUserKey(), user, cfg);
  return unwrapUserKey(w.wrapped, w.keyVersion, user, cfg);
}

Deno.test('what goes in comes out, and looks different every time', async () => {
  const k = await key();
  const one = await seal(k, 'x', bytes('héllo 🌙'));
  const two = await seal(k, 'x', bytes('héllo 🌙'));
  assert.equal(text(await open(k, 'x', one)), 'héllo 🌙');
  assert.notDeepEqual(one, two);
  assert.equal(text(await open(k, 'x', await seal(k, 'x', bytes('')))), '');
});

Deno.test('tampering, or moving data to another place, is caught', async () => {
  const k = await key();
  const box = await seal(k, 'user|row', bytes('data'));
  for (let i = 0; i < box.length; i++) {
    const bad = box.slice();
    bad[i] ^= 1;
    await assert.rejects(open(k, 'user|row', bad), `byte ${i}`);
  }
  await assert.rejects(open(k, 'user|row2', box));
  await assert.rejects(open(k, 'user2|row', box));
  await assert.rejects(open(await key(), 'user|row', box));
  await assert.rejects(open(k, 'user|row', box.slice(0, 5)));
});

Deno.test('an account key opens only with its master key and for its account', async () => {
  const cfg = await config();
  const w = await wrapUserKey(newUserKey(), U, cfg);
  await unwrapUserKey(w.wrapped, 1, U, cfg);
  await assert.rejects(unwrapUserKey(w.wrapped, 1, 'user-b', cfg));
  await assert.rejects(unwrapUserKey(w.wrapped, 1, U, await config({ STATION_MASTER_KEY_1: b64(9) })));
  await assert.rejects(unwrapUserKey(w.wrapped, 7, U, cfg));
});

Deno.test('old accounts still open after a second master key is added', async () => {
  const before = await config();
  const w = await wrapUserKey(newUserKey(), U, before);
  const after = await config({ STATION_MASTER_KEY_2: b64(2) });
  assert.equal(after.currentKey, 2);
  await unwrapUserKey(w.wrapped, w.keyVersion, U, after);
  assert.equal((await wrapUserKey(newUserKey(), U, after)).keyVersion, 2);
});

Deno.test('row ids are stable, unlinkable across accounts and unambiguous', async () => {
  const k = await key();
  const id = await rowId(k, 'budgets', '2026-12_groceries');
  assert.match(id, /^[\w-]{43}$/);
  assert.equal(id, await rowId(k, 'budgets', '2026-12_groceries'));
  assert.notEqual(id, await rowId(await key(), 'budgets', '2026-12_groceries'));
  assert.notEqual(await rowId(k, 'a', 'b/c'), await rowId(k, 'a/b', 'c'));
});

Deno.test('the server will not start with a missing or damaged setting, and never repeats a key', async () => {
  const bad: [Record<string, string>, RegExp][] = [
    [{ STATION_MASTER_KEY_1: '' }, /STATION_MASTER_KEY_1 is not set/],
    [{ STATION_MASTER_KEY_1: b64(5, 31) }, /32 bytes/],
    [{ STATION_MASTER_KEY_1: 'not base64!' }, /base64/],
    [{ REST_URL: '' }, /REST_URL is not set/],
  ];
  for (const [over, message] of bad) {
    await assert.rejects(config(over), (e: Error) => {
      assert.match(e.message, message);
      const v = over.STATION_MASTER_KEY_1;
      assert.ok(!v || !e.message.includes(v));
      return true;
    });
  }
  const cfg = await config();
  assert.equal(cfg.restUrl, 'http://b:2');
  assert.equal(cfg.publicUrl, 'https://station.test');
});
