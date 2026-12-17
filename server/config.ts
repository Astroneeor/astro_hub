/** Everything the server needs to know, read from the environment once at start. */
export interface Config {
  authUrl: string;
  restUrl: string;
  storageUrl: string;
  masterKeys: Map<number, CryptoKey>;
  currentKey: number;
  turnstileSiteKey: string;
  googleEnabled: boolean;
  publicUrl: string;
  /** Feature requests (server/feedback.ts).  No key: the form says requests aren't set up. */
  resendKey: string;
  resendUrl: string;
  feedbackTo: string;
  feedbackFrom: string;
  /** Account ids that may connect assistants (server/connections.ts).  `all` means everyone, empty means nobody. */
  assistantUsers: string[];
}

type Env = Record<string, string | undefined>;

const need = (env: Env, name: string) => {
  const v = env[name]?.trim();
  if (!v) throw new Error(`${name} is not set`);
  return v;
};
const url = (env: Env, name: string) => new URL(need(env, name)).href.replace(/\/+$/, '');

/**
 * Master keys come as STATION_MASTER_KEY_1, _2, ... each 32 random bytes in base64. The highest number locks new
 * accounts' keys; the older ones stay so existing accounts still open. Errors never include a key's value.
 */
async function masterKeys(env: Env): Promise<Map<number, CryptoKey>> {
  const keys = new Map<number, CryptoKey>();
  for (const [name, value] of Object.entries(env)) {
    const m = /^STATION_MASTER_KEY_(\d+)$/.exec(name);
    if (!m || !value) continue;
    let raw: Uint8Array<ArrayBuffer>;
    try {
      raw = Uint8Array.from(atob(value.trim()), (c) => c.charCodeAt(0));
    } catch {
      throw new Error(`${name} is not valid base64`);
    }
    if (raw.length !== 32) throw new Error(`${name} must be exactly 32 bytes`);
    keys.set(Number(m[1]), await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));
  }
  if (!keys.size) throw new Error('STATION_MASTER_KEY_1 is not set');
  return keys;
}

export async function loadConfig(env: Env): Promise<Config> {
  const keys = await masterKeys(env);
  return {
    authUrl: url(env, 'AUTH_URL'),
    restUrl: url(env, 'REST_URL'),
    storageUrl: url(env, 'STORAGE_URL'),
    publicUrl: new URL(need(env, 'PUBLIC_URL')).origin,
    masterKeys: keys,
    currentKey: Math.max(...keys.keys()),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() ?? '',
    googleEnabled: env.GOOGLE_ENABLED === 'true',
    resendKey: env.RESEND_API_KEY?.trim() ?? '',
    resendUrl: env.RESEND_URL?.trim() || 'https://api.resend.com/emails',
    feedbackTo: env.FEEDBACK_TO?.trim() || 'support@neeorlab.dev',
    feedbackFrom: env.FEEDBACK_FROM?.trim() || 'Station requests <requests@neeorlab.dev>',
    assistantUsers: (env.ASSISTANT_USERS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  };
}
