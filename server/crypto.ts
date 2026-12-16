/**
 * Encryption for everything people store.  AES-256-GCM with a fresh random IV each time.
 *
 * master key (only in the server's environment) locks -> each account's key (in the database) -> records and files.
 * The `aad` text ties each piece to its account and row: moved anywhere else, it no longer opens.
 */
import type { Config } from './config.ts';

type Bytes = Uint8Array<ArrayBuffer>;
export interface UserKey {
  enc: CryptoKey;
  mac: CryptoKey;
}

const FORMAT = 1;
const IV = 12;
const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;

export const toBase64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
};
export const fromBase64 = (s: string): Bytes => {
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

export async function lock(key: CryptoKey, aad: string, plain: Bytes): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const additionalData = utf8(`${FORMAT}|${aad}`);
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, plain);
  const out = new Uint8Array(1 + IV + box.byteLength);
  out[0] = FORMAT;
  out.set(iv, 1);
  out.set(new Uint8Array(box), 1 + IV);
  return out;
}

export async function unlock(key: CryptoKey, aad: string, box: Bytes): Promise<Bytes> {
  if (box[0] !== FORMAT) throw new Error('unknown format');
  const iv = box.subarray(1, 1 + IV);
  const additionalData = utf8(`${FORMAT}|${aad}`);
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, box.subarray(1 + IV)),
  );
}

export const newUserKey = (): Bytes => crypto.getRandomValues(new Uint8Array(32));

const wrapAad = (userId: string, version: number) => `account-key|${userId}|${version}`;

export async function wrapUserKey(
  raw: Bytes,
  userId: string,
  cfg: Config,
): Promise<{ wrapped: string; keyVersion: number }> {
  const keyVersion = cfg.currentKey;
  const box = await lock(cfg.masterKeys.get(keyVersion)!, wrapAad(userId, keyVersion), raw);
  return { wrapped: toBase64(box), keyVersion };
}

export async function unwrapUserKey(
  wrapped: string,
  keyVersion: number,
  userId: string,
  cfg: Config,
): Promise<UserKey> {
  const master = cfg.masterKeys.get(keyVersion);
  if (!master) throw new Error(`master key ${keyVersion} is missing`);
  const raw = await unlock(master, wrapAad(userId, keyVersion), fromBase64(wrapped));
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  const from = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8(info) });
  const enc = await crypto.subtle.deriveKey(
    from('station data'),
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  const mac = await crypto.subtle.deriveKey(
    from('station ids'),
    base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign'],
  );
  return { enc, mac };
}

/** The scrambled name a record or file is stored under.  Same input, same name; meaningless without the key. */
export async function rowId(key: UserKey, col: string, id: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', key.mac, utf8(JSON.stringify([col, id])));
  return toBase64(new Uint8Array(sig)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export const seal = (key: UserKey, aad: string, plain: Bytes) => lock(key.enc, aad, plain);
export const open = (key: UserKey, aad: string, box: Bytes) => unlock(key.enc, aad, box);
