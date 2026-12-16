import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { launch, startStation, signIn, setUp, watchErrors } from './helpers.mjs';

let browser, app;
before(async () => { browser = await launch(); app = await startStation(); });
after(async () => { await browser?.close(); await app?.close(); });

const fresh = async (opts = {}) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, ...opts }); return { ctx, page: await ctx.newPage() }; };
const address = () => `n${randomBytes(4).toString('hex')}@station.test`;
const message = (page) => page.locator('#acMsg').innerText();
const inApp = (page) => setUp(page);
async function signUp(page, email, pass) {
  await page.goto(app.url); await page.click('[data-ac="signup"]');
  await page.fill('#acEmail', email); await page.fill('#acPass', pass); await page.click('#acGo');
}

test('sign up, confirm with the emailed code, and stay signed in', async () => {
  const { ctx, page } = await fresh(); const errors = watchErrors(page); const email = address();
  await page.goto(app.url); await page.waitForSelector('#acEmail');
  assert.equal(await page.locator('#content').count(), 0, 'nothing of the app shows before signing in');
  await page.click('[data-ac="signup"]');
  assert.match(await page.locator('#account').innerText(), /Your data is encrypted in storage\. Station's server holds the key, so the person who runs it, Neeor, could technically read it\. Other users can't\./);
  await page.fill('#acEmail', `  ${email.toUpperCase()} `); await page.fill('#acPass', 'a long password'); await page.click('#acGo');
  await page.waitForSelector('#acCode');
  const mail = await app.code(email);
  assert.match(mail.text, /STATION/); assert.ok(!/https?:\/\//.test(mail.text), 'a code, not a link');
  await page.fill('#acCode', mail.code.slice(0, 3) + ' ' + mail.code.slice(3)); await page.click('#acGo');
  await inApp(page);
  assert.equal(await page.evaluate(() => Account.session().email), email);
  await page.reload(); await inApp(page);
  assert.deepEqual(errors, []);
  // the password typed at sign-up is the one that works
  const other = await fresh(); await signIn(other.page, app, { email, password: 'a long password' });
  await other.ctx.close(); await ctx.close();
});

test('a wrong code says so and the right one still works', async () => {
  const { ctx, page } = await fresh(); const email = address();
  await signUp(page, email, 'a long password'); await page.waitForSelector('#acCode');
  const { code } = await app.code(email);
  await page.fill('#acCode', code === '000000' ? '111111' : '000000'); await page.click('#acGo');
  await page.waitForFunction(() => /isn’t right, or it has expired/.test(document.querySelector('#acMsg').textContent));
  await page.fill('#acCode', code); await page.click('#acGo'); await inApp(page);
  await ctx.close();
});

test('closing the app to read the email doesn’t lose your place', async () => {
  const { ctx, page } = await fresh(); const email = address();
  await signUp(page, email, 'a long password'); await page.waitForSelector('#acCode');
  await page.reload(); await page.waitForSelector('#acCode');
  await page.fill('#acCode', (await app.code(email)).code); await page.click('#acGo');
  await page.waitForSelector('#acNew'); // the typed password was never stored, so it asks again
  await page.fill('#acNew', 'another password'); await page.click('#acGo'); await inApp(page);
  const other = await fresh(); await signIn(other.page, app, { email, password: 'another password' });
  await other.ctx.close(); await ctx.close();
});

test('short passwords are refused with the rule', async () => {
  const { ctx, page } = await fresh();
  await signUp(page, address(), '123456789');
  assert.match(await message(page), /at least 10 characters/);
  await ctx.close();
});

test('a forgotten password can be reset by email', async () => {
  const who = await app.account(); const { ctx, page } = await fresh();
  await page.goto(app.url); await page.fill('#acEmail', who.email); await page.fill('#acPass', 'wrong password'); await page.click('#acGo');
  await page.waitForFunction(() => /Wrong email or password/.test(document.querySelector('#acMsg').textContent));
  await page.click('[data-ac="forgot"]');
  assert.equal(await page.inputValue('#acEmail'), who.email);
  await page.click('#acGo'); await page.waitForSelector('#acCode');
  await page.fill('#acCode', (await app.code(who.email, 2)).code); await page.click('#acGo');
  await page.waitForSelector('#acNew'); await page.fill('#acNew', 'brand new pass'); await page.click('#acGo'); await inApp(page);
  const other = await fresh(); await signIn(other.page, app, { ...who, password: 'brand new pass' });
  await other.ctx.close(); await ctx.close();
});

test('the form doesn’t reveal who has an account', async () => {
  const who = await app.account(); const { ctx, page } = await fresh();
  await signUp(page, who.email, 'a long password'); await page.waitForSelector('#acCode');
  assert.match(await page.locator('#account').innerText(), /already have an account/);
  await ctx.close();
});

test('two tabs renewing at the same moment both stay signed in', async () => {
  const who = await app.account(); const { ctx, page } = await fresh(); await signIn(page, app, who);
  const two = await ctx.newPage(); await two.goto(app.url); await inApp(two);
  let renewals = 0; ctx.on('request', (r) => { if (/grant_type=refresh_token/.test(r.url())) renewals++; });
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('station.session')); s.exp = 0; localStorage.setItem('station.session', JSON.stringify(s)); });
  const [a, b] = await Promise.all([page, two].map((p) => p.evaluate(() => Account.token())));
  assert.equal(a, b); assert.equal(renewals, 1);
  await ctx.close();
});

test('a refused renewal asks to sign in again; a dropped connection doesn’t', async () => {
  const who = await app.account(); const { ctx, page } = await fresh(); await signIn(page, app, who);
  const spoil = (refresh) => page.evaluate((r) => { const s = JSON.parse(localStorage.getItem('station.session')); s.exp = 0; if (r) s.refresh = r; localStorage.setItem('station.session', JSON.stringify(s)); }, refresh);
  await spoil(null); await ctx.setOffline(true);
  assert.equal(await page.evaluate(() => Account.token().then(() => 'ok', (e) => !!e.signedOut)), false);
  assert.ok(await page.evaluate(() => !!Account.session()));
  let status = 404; // an answer from the proxy in front, not from the sign-in service
  await page.route('**/auth/v1/token**', (r) => r.fulfill({ status, contentType: 'text/plain', body: 'error page' })); await ctx.setOffline(false);
  for (status of [404, 403]) {
    assert.equal(await page.evaluate(() => Account.token().then(() => 'ok', (e) => !!e.signedOut)), false, `a bare ${status} isn’t a refusal`);
    assert.ok(await page.evaluate(() => !!Account.session()));
  }
  await page.unroute('**/auth/v1/token**');
  await spoil('not-a-real-token');
  assert.equal(await page.evaluate(() => Account.token().then(() => 'ok', (e) => !!e.signedOut)), true);
  await page.waitForSelector('#account #acPass');
  assert.match(await page.locator('#account').innerText(), /sign-in has expired/i);
  assert.equal(await page.inputValue('#acEmail'), who.email);
  await ctx.close();
});

test('Google: the button shows only when set up, and a cancelled or refused sign-in is explained', async () => {
  const { ctx, page } = await fresh(); await page.goto(app.url); await page.waitForSelector('#acEmail');
  assert.equal(await page.locator('[data-ac="google"]').count(), 0);
  await page.route('**/config.json', (r) => r.fulfill({ json: { googleEnabled: true, turnstileSiteKey: '', version: 'x' } }));
  let asked = null; await page.route('**/auth/v1/authorize?**', (r) => { asked = new URL(r.request().url()).searchParams; return r.fulfill({ body: 'google' }); });
  await page.goto(app.url); await page.click('[data-ac="google"]'); await page.waitForURL('**/authorize?**');
  assert.equal(asked.get('provider'), 'google'); assert.equal(asked.get('code_challenge_method'), 's256'); assert.ok(asked.get('code_challenge').length >= 43);
  await page.goto(app.url + '/?error=access_denied&error_description='); await page.waitForSelector('#acEmail');
  assert.match(await message(page), /cancelled/i);
  assert.equal(new URL(page.url()).search, '');
  // Google said yes, but Station isn't taking new accounts: that isn't a cancel
  for (const q of ['error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed+for+this+instance', 'error=server_error&error_description=Signups+not+allowed+for+this+instance']) {
    await page.goto(app.url + '/?' + q); await page.waitForSelector('#acEmail');
    const m = await message(page); assert.doesNotMatch(m, /cancelled/i); assert.match(m, /isn’t taking new accounts/);
  }
  await ctx.close();
});

test('after expiring mid-use, signing in again still includes the bot check', async () => {
  const who = await app.account(); const { ctx, page } = await fresh(); await signIn(page, app, who);
  await page.route('**/config.json', (r) => r.fulfill({ json: { googleEnabled: true, turnstileSiteKey: 'test-key', version: 'x' } }));
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.turnstile={render:(el,o)=>{window.__o=o;return "1"},execute:()=>window.__o.callback("person-ok"),remove(){}}' }));
  await page.reload(); await inApp(page); // signed in, so the page itself had no reason to ask for the config
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('station.session')); s.exp = 0; s.refresh = 'not-a-real-token'; localStorage.setItem('station.session', JSON.stringify(s)); });
  await page.evaluate(() => Account.token().catch(() => {}));
  await page.waitForSelector('#account #acPass');
  assert.equal(await page.locator('[data-ac="google"]').count(), 1);
  const sent = page.waitForRequest(/grant_type=password/);
  await page.fill('#acPass', who.password); await page.click('#acGo');
  assert.equal((await sent).postDataJSON().gotrue_meta_security?.captcha_token, 'person-ok');
  await ctx.close();
});

test('a renewal that answers late can’t undo a sign-out or replace a newer sign-in', async () => {
  const who = await app.account(); const { ctx, page } = await fresh(); await signIn(page, app, who); await page.waitForFunction(() => !Supa.busy && !Store.dirty.size);
  for (const later of [null, { userId: 'someone-else', email: 'x@station.test', access: 'a', refresh: 'b', exp: 9e15 }]) {
    const before = await page.evaluate(() => localStorage.getItem('station.session'));
    let go; const held = new Promise((ok) => { go = ok; });
    await page.route('**/auth/v1/token?**', async (r) => { const res = await r.fetch(); await held; await r.fulfill({ response: res }); });
    const asked = page.waitForRequest(/grant_type=refresh_token/);
    const done = page.evaluate(() => Account.token(true).then(() => 'ok', () => 'refused')); await asked;
    await page.evaluate((s) => { if (s) localStorage.setItem('station.session', JSON.stringify(s)); else localStorage.removeItem('station.session'); }, later);
    go(); assert.equal(await done, 'refused');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('station.session'))), later);
    await page.unroute('**/auth/v1/token?**'); await page.evaluate((s) => localStorage.setItem('station.session', s), before);
  }
  await ctx.close();
});

test('a first visit keeps what was typed when the person switches apps', async () => {
  const { ctx, page } = await fresh(); await page.goto(app.url); await page.click('[data-ac="signup"]');
  await page.fill('#acEmail', 'new@station.test'); await page.fill('#acPass', 'a long password'); await page.waitForFunction(() => navigator.serviceWorker.controller);
  const hide = (h) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await page.waitForTimeout(200); await hide(true); await page.waitForTimeout(700);
  assert.equal(await page.inputValue('#acEmail', { timeout: 2000 }), 'new@station.test'); assert.equal(await page.inputValue('#acPass', { timeout: 2000 }), 'a long password');
  await ctx.close();
});

test('the privacy policy and terms can be read without an account, and sign-up links to them', async () => {
  const { ctx, page } = await fresh(); await page.goto(app.url); const links = () => page.locator('#account form a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
  assert.deepEqual(await links(), ['/terms.html', '/privacy.html']); await page.click('[data-ac="signup"]'); assert.deepEqual(await links(), ['/terms.html', '/privacy.html']);
  assert.match(await page.locator('#account').innerText(), /By creating an account you agree to the Terms and Privacy policy/);
  const errors = watchErrors(page);
  for (const [f, words] of [['privacy', [/Cloudflare/, /Resend/, /Neeor technically could/, /Delete account/]], ['terms', [/16 or older/, /as it is/, /privacy policy/]]]) {
    await page.goto(`${app.url}/${f}.html`); const t = await page.locator('main').innerText(); for (const w of words) assert.match(t, w);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  }
  assert.deepEqual(errors, []); await ctx.close();
});
