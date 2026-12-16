// The add-on library in Settings, and feature requests sent to support.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, startStation, watchErrors } from './helpers.mjs';

let browser, app;
before(async () => { browser = await launch(); app = await startStation(); });
after(async () => { await browser?.close(); await app?.close(); });

const nav = (page) => page.locator('#nav, nav').first().innerText();
async function newAccount() {
  const who = await app.account(); const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
  await page.goto(app.url); await page.fill('#acEmail', who.email); await page.fill('#acPass', who.password); await page.click('#acGo');
  return { who, ctx, page };
}
const openLibrary = async (page) => { await page.evaluate(() => App.go('settings')); await page.click('[data-act="addonLibrary"]'); await page.waitForSelector('.modal .lib-card'); };

test('set-up only asks for a name; add-ons come from the library in Settings', async () => {
  const { ctx, page } = await newAccount(); const errors = watchErrors(page);
  await page.waitForSelector('#account[data-screen="name"]');
  await page.fill('#acName', 'Sam'); await page.click('#acGo');
  await page.waitForSelector('#content > *');
  assert.equal(await page.locator('#account[data-screen="addons"]').count(), 0);
  assert.deepEqual(await page.evaluate(() => Settings.get().addons), []);
  assert.ok(await page.evaluate(() => Store.all('habits').length > 0), 'starters still added');

  await openLibrary(page);
  const cards = page.locator('.modal .lib-card');
  assert.deepEqual(await page.locator('.modal .lib-card:not(.lib-ask) h3').allTextContents(), ['75 Hard', 'Islam', '10-day gym rotation']);
  assert.equal(await page.locator('.modal [data-act="addonAdd"]').count(), 3);

  await page.click('.modal .lib-card:has-text("75 Hard") [data-act="addonAdd"]');
  await page.waitForSelector('.modal .lib-card:has-text("75 Hard") [data-act="addonRemove"]');
  assert.deepEqual(await page.evaluate(() => Settings.get().addons), ['hard75']);
  assert.equal(await page.evaluate(() => Addons.hides('hard75')), false);
  // straight there from the card
  await page.click('.modal .lib-card:has-text("75 Hard") [data-act="addonOpen"]');
  await page.waitForFunction(() => App.route === 'hard75');

  await openLibrary(page);
  await page.click('.modal .lib-card:has-text("75 Hard") [data-act="addonRemove"]'); await page.click('.modal [data-ok]');
  await page.waitForSelector('.modal .lib-card:has-text("75 Hard") [data-act="addonAdd"]');
  assert.deepEqual(await page.evaluate(() => Settings.get().addons), []);
  assert.equal(await page.evaluate(() => Addons.hides('hard75')), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a feature request says what will be sent, sends it, and keeps the words if it fails', async () => {
  const { who, ctx, page } = await newAccount(); const errors = watchErrors(page);
  await page.waitForSelector('#account[data-screen="name"]'); await page.fill('#acName', 'Sam'); await page.click('#acGo'); await page.waitForSelector('#content > *');
  let answer = 503; const got = [];
  await page.route('**/api/feedback', (r) => { got.push(r.request().postDataJSON()); r.fulfill(answer === 204 ? { status: 204 } : { status: answer, contentType: 'application/json', body: JSON.stringify({ error: 'Your request couldn’t be sent right now. Try again later.', code: 'unavailable' }) }); });

  await openLibrary(page);
  await page.click('.modal [data-act="featureRequest"]');
  await page.waitForSelector('#frTitle');
  assert.equal(await page.isChecked('input[name="frKind"][value="addon"]'), true, 'asking from the library means an add-on');
  const form = await page.locator('.modal').last().innerText();
  assert.match(form, new RegExp(who.email.replace('.', '\\.')), 'shows the address a reply would go to');
  assert.match(form, /Station version, theme, add-ons/);

  await page.fill('#frTitle', 'Scholarship tracker');
  await page.fill('#frDetails', 'Keep applications and deadlines in one place.');
  await page.fill('#frTracks', 'Name, amount, deadline, status');
  await page.fill('#frConnects', 'University portal');
  await page.selectOption('#frOften', 'weekly');
  await page.click('[data-act="frSend"]');
  await page.waitForSelector('.modal .notice.warn:has-text("couldn’t be sent")');
  assert.equal(await page.inputValue('#frTitle'), 'Scholarship tracker', 'nothing typed is lost');

  answer = 204; await page.click('[data-act="frSend"]');
  await page.waitForSelector('.modal:has-text("Thanks")');
  const sent = got.at(-1);
  assert.equal(sent.kind, 'addon'); assert.equal(sent.title, 'Scholarship tracker'); assert.equal(sent.tracks, 'Name, amount, deadline, status');
  assert.equal(sent.connects, 'University portal'); assert.equal(sent.often, 'weekly'); assert.equal(sent.reply, true);
  assert.ok(sent.context.version && sent.context.theme && Array.isArray(sent.context.addons) && sent.context.device, JSON.stringify(sent.context));
  assert.deepEqual(errors.filter((e) => !/503/.test(e)), []);

  // from Settings too, and the email can be left out
  await page.keyboard.press('Escape'); await page.evaluate(() => { Modal.closeAll(); App.go('settings'); });
  await page.click('#content [data-act="featureRequest"]'); await page.waitForSelector('#frTitle');
  await page.check('input[name="frKind"][value="connection"]'); await page.fill('#frTitle', 'Canvas grades'); await page.fill('#frDetails', 'Bring my course grades in.');
  await page.uncheck('#frReply'); await page.click('[data-act="frSend"]'); await page.waitForSelector('.modal:has-text("Thanks")');
  assert.equal(got.at(-1).kind, 'connection'); assert.equal(got.at(-1).reply, false);

  // a request with no title isn't sent
  const before = got.length; await page.keyboard.press('Escape'); await page.evaluate(() => Modal.closeAll());
  await page.click('#content [data-act="featureRequest"]'); await page.waitForSelector('#frTitle'); await page.click('[data-act="frSend"]');
  assert.equal(got.length, before); assert.match(await page.locator('.modal').last().innerText(), /title/i);
  await ctx.close();
});
