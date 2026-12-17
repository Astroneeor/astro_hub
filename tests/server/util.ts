import { createHandler } from '../../server/main.ts';
import type { Config } from '../../server/config.ts';

export const ROOT = new URL('../../', import.meta.url).pathname;

export async function testConfig(over: Partial<Config> = {}): Promise<Config> {
  const key = await crypto.subtle.importKey('raw', new Uint8Array(32).fill(7), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  return {
    authUrl: 'http://auth.invalid',
    restUrl: 'http://rest.invalid',
    storageUrl: 'http://storage.invalid',
    masterKeys: new Map([[1, key]]),
    currentKey: 1,
    turnstileSiteKey: '',
    googleEnabled: false,
    publicUrl: 'https://station.test',
    resendKey: '',
    resendUrl: 'http://resend.invalid/emails',
    feedbackTo: 'support@neeorlab.dev',
    feedbackFrom: 'Station requests <requests@neeorlab.dev>',
    assistantUsers: [],
    ...over,
  };
}

export async function testApp(over: Partial<Config> = {}, root = ROOT) {
  const handle = await createHandler(await testConfig(over), root);
  return (path: string, init?: RequestInit) => handle(new Request('https://station.test' + path, init));
}
