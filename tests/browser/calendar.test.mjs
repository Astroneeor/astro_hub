// Apple Calendar both ways: the private link calendar apps subscribe to, and shared calendars shown read-only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, startStation, signIn, watchErrors } from './helpers.mjs';

let browser, app;
before(async () => { browser = await launch(); app = await startStation(); });
after(async () => { await browser?.close(); await app?.close(); });

const profile = async (who) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage(); await signIn(page, app, who); return { ctx, page }; };
const feed = async (link) => { const r = await fetch(link.replace(/^webcal:/, 'http:')); return [r.status, r.status === 200 ? await r.text() : '']; };
const linkOf = (page) => page.inputValue('#feedUrl');
const openPanel = async (page) => { await page.click('[data-act="calApple"]'); await page.waitForSelector('.modal:has-text("Station → Apple Calendar")'); };

test('the calendar link carries events and reminders, keeps up with edits, and can be replaced or turned off', async () => {
  const who = await app.account(); const a = await profile(who); const errors = watchErrors(a.page);
  await a.page.evaluate(() => {
    const t = D.add(D.today(), 1);
    Store.put('events', { id: 'e1', title: 'zebra dentist', date: t, startTime: '10:00', endTime: '11:00', reminder: 30, notes: 'private words' });
    Store.put('events', { id: 'e2', title: 'long ago', date: D.add(D.today(), -400) });
  });
  await a.page.evaluate(() => App.go('calendar')); await openPanel(a.page);
  await a.page.click('[data-act="feedOn"]'); await a.page.waitForSelector('#feedUrl');
  const link = await linkOf(a.page);
  assert.match(link, /^webcal:\/\/localhost:\d+\/cal\/[A-Za-z0-9_-]{43}\.ics$/);
  let [status, text] = await feed(link);
  assert.equal(status, 200);
  assert.match(text, /SUMMARY:zebra dentist/); assert.match(text, /BEGIN:VALARM/); assert.match(text, /X-WR-CALNAME:Station/);
  assert.doesNotMatch(text, /private words/, 'notes stay out unless asked for');
  assert.doesNotMatch(text, /long ago/);

  // an edit reaches the link by itself, a few seconds later
  await a.page.evaluate(() => Store.put('events', { id: 'e3', title: 'zebra haircut', date: D.today() }));
  for (let i = 0; i < 40 && !/zebra haircut/.test(text); i++) { await new Promise((ok) => setTimeout(ok, 500)); [, text] = await feed(link); }
  assert.match(text, /zebra haircut/);

  // another device sees the same link, and makes a new one
  const b = await profile(who); await b.page.evaluate(() => Supa.sync());
  await b.page.evaluate(() => App.go('calendar')); await openPanel(b.page);
  assert.equal(await linkOf(b.page), link);
  await b.page.click('[data-act="feedRotate"]'); await b.page.click('.modal [data-ok]');
  await b.page.waitForFunction((old) => document.querySelector('#feedUrl')?.value !== old, link);
  const fresh = await linkOf(b.page);
  assert.deepEqual(await feed(link), [404, '']);
  assert.equal((await feed(fresh))[0], 200);

  await b.page.evaluate(() => Supa.sync());
  // the first device hasn't heard yet: its update can't bring the old link back
  await a.page.evaluate(() => CalFeed.publish());
  assert.deepEqual(await feed(link), [404, '']);
  assert.match(await a.page.evaluate(() => CalFeed.status().error), /another device/);
  // …then it catches up with the new link on its own
  await a.page.waitForFunction((l) => CalFeed.url('webcal') === l && !CalFeed.status().error, fresh, { timeout: 20000 });

  // turning it off
  await b.page.click('[data-act="feedOff"]'); await b.page.click('.modal [data-ok]');
  await b.page.waitForSelector('[data-act="feedOn"]');
  assert.deepEqual(await feed(fresh), [404, '']);
  assert.deepEqual(errors.filter((e) => !/409/.test(e)), [], 'only the expected refusal');
  await a.ctx.close(); await b.ctx.close();
});

test('a shared iCloud calendar shows read-only, and never goes into the calendar link', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who); const errors = watchErrors(page);
  const day = await page.evaluate(() => D.today()); const ymd = day.replace(/-/g, '');
  const shared = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Family\r\nBEGIN:VEVENT\r\nUID:c1@icloud\r\nDTSTART:${ymd}T190000\r\nDTEND:${ymd}T200000\r\nSUMMARY:zebra concert\r\nLOCATION:Town hall\r\nDESCRIPTION:secret description\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  const asked = [];
  await page.route('**/api/calendar-import**', (r) => { asked.push(new URL(r.request().url()).searchParams.get('url')); r.fulfill({ status: 200, contentType: 'text/calendar', body: shared }); });
  await page.evaluate(() => { App.go('calendar'); UI.set('calView', 'day'); bump(); }); await openPanel(page);
  await page.fill('#extUrl', 'webcal://p01-caldav.icloud.com/published/2/abc');
  await page.click('[data-act="extAdd"]');
  await page.waitForSelector('.modal .item:has-text("Family")');
  assert.deepEqual(asked, ['webcal://p01-caldav.icloud.com/published/2/abc']);
  assert.match(await page.locator('.modal .item:has-text("Family")').innerText(), /1 event/);
  await page.click('.modal [data-close]');

  const chip = page.locator('#calBody .ext:has-text("zebra concert")');
  await chip.first().waitFor();
  assert.equal(await chip.first().getAttribute('draggable'), 'false');
  await chip.first().click();
  const detail = await page.locator('.modal').last().innerText();
  assert.match(detail, /Family/); assert.match(detail, /Town hall/); assert.match(detail, /read-only/);
  assert.doesNotMatch(detail, /Edit/);
  assert.equal(await page.evaluate(() => JSON.stringify(Local.get('extcal')).includes('secret description')), false, 'descriptions are not kept');
  await page.click('.modal [data-close]');

  // turning on the link: the shared event stays out of it
  await openPanel(page); await page.click('[data-act="feedOn"]'); await page.waitForSelector('#feedUrl');
  const [, text] = await feed(await linkOf(page));
  assert.doesNotMatch(text, /zebra concert/);

  // removing the calendar removes its events
  await page.click('[data-act="extRemove"]'); await page.click('.modal [data-close]');
  assert.equal(await page.locator('#calBody .ext').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('shared calendar links from other sites are refused with a clear message', async () => {
  const who = await app.account(); const { ctx, page } = await profile(who);
  await page.evaluate(() => App.go('calendar')); await openPanel(page);
  await page.fill('#extUrl', 'https://example.com/cal.ics'); await page.click('[data-act="extAdd"]');
  await page.waitForSelector('.toast:has-text("iCloud, Google Calendar and Outlook")');
  assert.equal(await page.evaluate(() => ExtCal.list().length), 0);
  await ctx.close();
});
