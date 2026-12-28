import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { glob, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { crc32 } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';
import postgres from 'postgres';

/** @import {Page, Locator} from '@playwright/test' */
/** @import {Channel, Message, Snapshot} from '@channel-reader/contracts' */
/** @typedef {typeof window & {reappeared?: boolean, setReaderTabHidden?: (value: boolean) => void}} TestWindow */

test('application sources and browser bundle are independent of the donor namespace', async () => {
  for await (const path of glob([
    '{apps,libs}/**/*.{ts,html,scss,css,js,json}', 'dist/web/browser/**/*.{js,css}'
  ])) {
    assert.equal(/twig/i.test(await readFile(path, 'utf8')), false, 'Donor identifier in ' + path);
  }
  assert.match(await readFile('dist/web/browser/main.js', 'utf8'), /ui-layout/);
});

// The fixture owns a fresh database and API process. No changes to the demo database.
test('channel reader acceptance', { timeout: 180_000 }, async t => {
  const name = 'reader_test_' + randomUUID().replaceAll('-', '');
  const serverUrl = 'postgres://reader:local_reader@127.0.0.1:55439/';
  const admin = postgres(serverUrl + 'postgres', { connect_timeout: 3 });
  t.after(() => admin.end({ timeout: 2 }));
  await admin`CREATE DATABASE ${admin(name)}`;
  const db = postgres(serverUrl + name);
  let browser, service;
  t.after(async () => {
    await browser?.close();
    if (service?.exitCode === null) service.kill();
    await db.end({ timeout: 2 });
    const cleanup = postgres(serverUrl + 'postgres');
    try { await cleanup`DROP DATABASE ${cleanup(name)} WITH (FORCE)`; }
    finally { await cleanup.end(); }
  });
  await db.unsafe(await readFile('seed.sql', 'utf8')).simple();
  const portProbe = createServer();
  await new Promise(resolve => portProbe.listen(0, '127.0.0.1', () => resolve(undefined)));
  const port = /** @type {import('node:net').AddressInfo} */ (portProbe.address()).port;
  await new Promise(resolve => portProbe.close(resolve));
  service = spawn(process.execPath, ['dist/api/server.cjs'], {
    env: { ...process.env, PORT: String(port), DATABASE_URL: serverUrl + name },
    stdio: 'ignore'
  });
  const base = 'http://127.0.0.1:' + port;
  const listApi = '/api/channels?userId=1';
  await expect.poll(async () => {
    if (service.exitCode !== null) throw new Error('API exited. Run npm run build first.');
    try { return (await fetch(base + listApi)).status; } catch { return 0; }
  }, { timeout: 15000 }).toBe(200);
  /** @overload @param {`/api/channels?${string}`} path @returns {Promise<Snapshot<Channel>>} */
  /** @overload @param {`/api/channels/${number}/messages?${string}`} path @returns {Promise<Snapshot<Message>>} */
  /** @param {string} path @returns {Promise<Snapshot<Channel> | Snapshot<Message>>} */
  async function api(path) {
    return (await fetch(base + path)).json();
  }
  /** @type {(id: number, user?: number) => Promise<number>} */
  const receipts = async (id, user = 1) => {
    const [row] = await db`select count(*)::int as count from message_reads
      where message_id = ${id} and user_id = ${user}`;
    return row.count;
  };
  /** @type {(channel: number, user?: number) => Promise<number>} */
  const unread = async (channel, user = 1) =>
    (await api(`/api/channels?userId=${user}`)).items.find(item => item.id === channel).unread;
  /** @type {(channel: number, content: string) => Promise<number>} */
  const insert = async (channel, content) => {
    const [row] = await db`insert into messages(channel_id,type,content,expires_at)
      values (${channel},'text',${content},now()+interval '10 minutes') returning id`;
    return row.id;
  };
  await t.test('seeded summaries, user-specific unread counts, validation and image payloads', async () => {
    const { items } = await api(listApi);
    assert.deepEqual(items.map(c => c.name), ['General','Announcements','Design','Support','Random']);
    assert.equal(items[0].latest.id, 4);
    assert.equal(items[0].unread, 3);
    assert.equal((await api('/api/channels?userId=2')).items[0].unread, 2);
    assert.deepEqual(items.slice(3).map(c => [c.latest, c.unread]), [[null, 0], [null, 0]]);
    assert.equal((await fetch(base + '/api/channels?userId=-1')).status, 400);
    const messages = (await api('/api/channels/3/messages?userId=1')).items;
    assert.equal(messages.filter(m => m.type === 'image').length, 2);
    assert(messages.find(m => m.type === 'image').content.startsWith('data:image/png;base64,'));
  });

  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || (existsSync(chromium.executablePath()) ? undefined : 'chrome')
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  /** @type {(name: string) => Locator} */
  const select = name => page.getByRole('navigation', { name: 'Channels', exact: true }).getByRole('button', { name: new RegExp(name) });
  /** @type {(id: string, view?: Page) => Promise<void>} */
  const shot = async (id, view = page) => {
    if (!process.env.QP_CAPTURE) return;
    await mkdir(process.env.QP_CAPTURE, { recursive: true });
    await view.evaluate(() => document.fonts.ready);
    await view.screenshot({ path: process.env.QP_CAPTURE + '/' + id + '.png', animations:'disabled' });
  };
  await t.test('loading, text and image, mobile selection and empty states', async () => {
    /** @type {() => void} */
    let release;
    /** @type {Promise<void>} */
    const pending = new Promise(resolve => { release = resolve; });
    await page.route('**/api/channels?*', async route => { await pending; await route.continue(); }, {times: 1});
    await page.goto(base);
    await expect(page.getByText('Loading channels…')).toBeVisible();
    await expect(page.getByRole('region',{name:'Channel messages'})).toHaveCount(0);
    await shot('desktop-loading');
    release();
    await expect.poll(() => unread(1)).toBe(0);
    await expect(select('General').locator('.badge')).toHaveCount(0, {timeout: 7000});
    await select('Design').click();
    const images = page.locator('article img');
    await expect(images).toHaveCount(1);
    await expect.poll(() => images.evaluateAll(nodes => nodes.every(element => {
      const img = /** @type {HTMLImageElement} */ (element);
      return img.complete && img.naturalWidth > 0;
    }))).toBe(true);
    await expect(page.locator('article').getByText(/Use <b>bold/)).toBeVisible();
    await expect(page.getByText('Image unavailable', {exact:false})).toBeVisible();
    await expect(select('Design')).toHaveAttribute('aria-current','true');
    await expect.poll(() => unread(3)).toBe(0);
    await expect(select('Design').locator('.badge')).toHaveCount(0, {timeout: 7000});
    await expect(select('Announcements').locator('.badge')).toHaveText('3');
    await shot('desktop-content');
    await select('Random').click();
    await expect(page.getByText('No active messages in this channel.')).toBeVisible();
    await shot('desktop-empty');
    await page.setViewportSize({width: 390, height: 844});
    await page.getByRole('button', {name:'← Channels'}).click();
    await expect(select('Random')).toHaveAttribute('aria-current','true');
    await expect(select('Announcements').locator('.badge')).toHaveText('3');
    await select('Design').click();
    await expect(page.getByRole('heading', {name:'Design'})).toBeVisible();
    await expect(images.first()).toBeVisible();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot('mobile-content');
    await page.setViewportSize({width:1280, height:800});
  });

  await t.test('header controls cycle independently, honor the system theme and persist across both destinations', async () => {
    const context = await browser.newContext({viewport:{width:1280,height:800},colorScheme:'light',reducedMotion:'reduce'});
    const view = await context.newPage();
    try {
      await view.goto(base);
      const header = view.getByRole('banner');
      const color = header.getByRole('button',{name:/^Color: /});
      const theme = header.getByRole('button',{name:/^Theme: /});
      const nav = view.getByRole('navigation',{name:'Application navigation'});
      const design = view.getByRole('navigation',{name:'Channels',exact:true}).getByRole('button',{name:/Design/});
      /** @type {() => Promise<string>} */
      const background = () => view.evaluate(() => getComputedStyle(document.body).backgroundColor);
      /** @type {() => Promise<string>} */
      const accentColor = () => color.locator('svg').evaluate(el => getComputedStyle(el).color);
      /** @type {(accent: string, mode: string) => Promise<void>} */
      const assertState = async (accent, mode) => {
        await expect(color).toHaveAccessibleName(new RegExp('^Color: ' + accent + '\\.'));
        await expect(theme).toHaveAccessibleName(new RegExp('^Theme: ' + mode + '\\.'));
        const stored = await view.evaluate(() => [localStorage.getItem('reader.accent'),localStorage.getItem('reader.theme')]);
        assert.deepEqual(stored,[accent,mode]);
        const titleBox = await header.getByRole('heading').boundingBox();
        const colorBox = await color.boundingBox();
        const themeBox = await theme.boundingBox();
        assert(colorBox.x >= titleBox.x+titleBox.width && themeBox.x >= colorBox.x+colorBox.width);
        assert(themeBox.x+themeBox.width <= view.viewportSize().width);
      };

      await assertState('blue','system');
      const lightBg = await background();
      const colors = [await accentColor()];
      await color.press('Enter');
      await assertState('green','system');
      colors.push(await accentColor());
      await color.click();
      await assertState('purple','system');
      colors.push(await accentColor());
      assert.equal(new Set(colors).size,3);
      await color.click();
      await assertState('blue','system');
      assert.equal(await accentColor(), colors[0]);
      await color.click();
      await theme.press('Space');
      await assertState('green','light');
      await view.emulateMedia({colorScheme:'dark'});
      assert.equal(await background(), lightBg);
      await theme.click();
      await assertState('green','dark');
      const darkBg = await background();
      assert.notEqual(darkBg,lightBg);
      await view.emulateMedia({colorScheme:'light'});
      assert.equal(await background(),darkBg);
      await design.click();
      await expect(view.getByText('Image unavailable', { exact: true })).toBeVisible();
      await expect(view.locator('article img')).toBeVisible();
      await shot('desktop-reader-appearance',view);

      await nav.getByRole('button',{name:'Compose'}).click();
      await assertState('green','dark');
      await theme.click();
      await assertState('green','system');
      await expect.poll(background).toBe(lightBg);
      await color.click();
      await theme.click();
      await assertState('purple','light');
      await view.reload();
      await assertState('purple','light');
      const channel = view.getByRole('combobox',{name:'Channel',exact:true});
      const ttl = view.getByRole('spinbutton',{name:'Expires after (minutes)'});
      const send = view.getByRole('button',{name:'Send message'});
      await channel.selectOption({label:'Random'});
      await view.getByRole('textbox',{name:'Message',exact:true}).fill('Shift handover is ready.');
      await ttl.fill('7');
      assert.equal(await send.evaluate(el=>getComputedStyle(el).backgroundColor), await accentColor());
      await shot('desktop-compose-appearance',view);

      await view.setViewportSize({width:390,height:844});
      await nav.getByRole('button',{name:'Reader'}).click();
      await design.click();
      await theme.click();
      await assertState('purple','dark');
      await expect(view.getByText('Image unavailable', { exact: true })).toBeVisible();
      await expect(view.locator('article img')).toBeVisible();
      await shot('mobile-reader-appearance',view);

      await nav.getByRole('button',{name:'Compose'}).click();
      await theme.click();
      await color.click();
      await color.click();
      await assertState('green','system');
      await expect.poll(background).toBe(lightBg);
      await view.emulateMedia({colorScheme:'dark'});
      await expect.poll(background).toBe(darkBg);
      await view.reload();
      await assertState('green','system');
      assert.equal(await background(),darkBg);
      await channel.selectOption({label:'Random'});
      await view.getByRole('combobox',{name:'Message type'}).selectOption('image');
      const [chart] = await db`select content from messages where id=10`;
      await view.locator('input[type=file]').setInputFiles({
        name:'shift-chart.png',mimeType:'image/png',buffer:Buffer.from(chart.content.split(',')[1],'base64')
      });
      await expect(view.getByRole('img',{name:'Selected image preview'})).toBeVisible();
      await ttl.fill('15');
      assert.equal(await send.evaluate(el=>getComputedStyle(el).backgroundColor), await accentColor());
      await shot('mobile-compose-appearance',view);
      const reopened = await context.newPage();
      await reopened.goto(base+'/admin');
      await expect(reopened.getByRole('button',{name:/^Color: green/})).toBeVisible();
      await expect(reopened.getByRole('button',{name:/^Theme: system/})).toBeVisible();
    } finally { await context.close(); }
  });

  await t.test('latest is a complete feed item and an active empty text has its own preview', async () => {
    /** @type {() => Promise<Channel[]>} */
    const channels = async () => (await api(listApi)).items;
    /** @type {(id: number) => Promise<Message[]>} */
    const feed = async id => (await api(`/api/channels/${id}/messages?userId=1`)).items;
    const design = (await channels()).find(c => c.id === 3);
    assert.deepEqual(design.latest, (await feed(3)).at(-1));
    assert.match(design.latest.content, /^data:image\/png;base64,/);

    const longText = 'Long active message. '.repeat(15);
    const [fixture] = await db`insert into messages(channel_id,type,content,expires_at)
      values (5,'text',${longText},now()+interval '10 minutes') returning id`;
    try {
      const latest = (await channels()).find(c => c.id === 5).latest;
      assert.deepEqual(latest, (await feed(5)).at(-1));
      assert.equal(latest.content, longText);
      await db`update messages set content='' where id=${fixture.id}`;
      await select('Random').click();
      await expect(select('Random').locator('small')).toHaveText('Empty message', {timeout: 7000});
      await expect.poll(() => receipts(fixture.id)).toBe(1);
      await expect(select('Random').locator('.badge')).toHaveCount(0, {timeout: 7000});
      await expect(page.locator('article')).toHaveCount(1);
    } finally {
      await db`delete from message_reads where message_id=${fixture.id}`;
      await db`delete from messages where id=${fixture.id}`;
    }
  });

  await t.test('rapid switch cancels older feed', async () => {
    /** @type {() => void} */
    let started;
    /** @type {() => void} */
    let release;
    /** @type {Promise<void>} */
    const beginning = new Promise(resolve => { started = resolve; });
    /** @type {Promise<void>} */
    const pending = new Promise(resolve => { release = resolve; });
    await page.route('**/channels/2/messages?*', async route => {
      started(); await pending; await route.continue().catch(() => undefined);
    }, {times: 1});
    await select('Announcements').click();
    await beginning;
    await select('Random').click();
    release();
    await expect(page.getByText('No active messages in this channel.')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'Random'})).toBeVisible();
    assert.equal(await unread(2), 3);
  });

  await t.test('poll catches inserts, client expires offline, UI recovers', async () => {
    await select('Random').click();
    await db`insert into messages(channel_id,type,content,expires_at)
      values (5,'text','Temporary dispatch',now()+interval '9 seconds')`;
    const temporary = page.locator('article').getByText('Temporary dispatch');
    await expect(temporary).toBeVisible({timeout: 6500});
    await page.context().setOffline(true);
    await expect(temporary).toHaveCount(0,{timeout: 11000});
    await expect(page.getByText('Message updates unavailable.',{exact:false})).toBeVisible();
    await shot('desktop-error');
    await page.context().setOffline(false);
    await expect(page.getByText('Message updates unavailable.',{exact:false})).toHaveCount(0,{timeout: 7000});
    await expect(page.getByText('No active messages in this channel.')).toBeVisible();
  });

  await t.test('an older server snapshot cannot resurrect an expired message', async () => {
    const view = await browser.newPage();
    try {
      let baseline;
      let responses = 0;
      /** @type {(millis: number) => string} */
      const iso = millis => new Date(millis).toISOString();
      await view.route('**/api/channels?*', route => {
        baseline ??= Date.now();
        return route.fulfill({ json: { now: iso(baseline), items: [
          { id: 1, name: 'Delayed channel', latest: null, unread: 0, nextExpiry: null }
        ] } });
      });
      await view.route('**/channels/1/messages?*', route => {
        responses++;
        return route.fulfill({ json: { now: iso(baseline), items: [{
          id: 1, type: 'text', content: 'Short-lived entry', unread: false,
          createdAt: iso(baseline - 1000), expiresAt: iso(baseline + 1400)
        }] } });
      });
      await view.goto(base);
      await expect(view.locator('article')).toContainText('Short-lived entry');
      await expect(view.locator('article')).toHaveCount(0, {timeout: 3000});
      await view.evaluate(() => {
        /** @type {TestWindow} */ (window).reappeared = false;
        new MutationObserver(() => {
          if (document.querySelector('article')) /** @type {TestWindow} */ (window).reappeared = true;
        }).observe(document.body, { childList: true, subtree: true });
      });
      await expect.poll(() => responses, {timeout: 6500}).toBeGreaterThan(1);
      await view.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await view.evaluate(() => /** @type {TestWindow} */ (window).reappeared), false);
    } finally { await view.close(); }
  });

  await t.test('DB outage reaches the API and recovers', async () => {
    await admin`alter database ${admin(name)} allow_connections false`;
    try {
      await admin`select pg_terminate_backend(pid) from pg_stat_activity where datname=${name}`;
      assert.equal((await fetch(base + listApi)).status >= 500, true);
    } finally { await admin`alter database ${admin(name)} allow_connections true`; }
    await expect.poll(async () => (await fetch(base + listApi)).status, {timeout:10000}).toBe(200);
  });
  assert.deepEqual(errors, []);
  await page.close();

  await t.test('an unopened channel keeps its preview offline until the preview itself expires', async () => {
    const view = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const [channel] = await db`insert into channels (name) values ('Dispatch') returning id`;
    try {
      await db`
        insert into messages (channel_id, type, content, created_at, expires_at) values
          (${channel.id}, 'text', 'Morning handover', now() - interval '2 hours', now() + interval '1 day'),
          (${channel.id}, 'text', 'Earlier update', now() - interval '1 hour', now() + interval '8 seconds'),
          (${channel.id}, 'text', 'Latest update', now(), now() + interval '15 seconds')
      `;
      await view.goto(base);
      const row = view.getByRole('navigation', { name: 'Channels', exact: true })
        .getByRole('button', { name: /Dispatch/ });
      const preview = row.locator('small');
      const badge = row.locator('.badge');
      await expect(preview).toHaveText('Latest update');
      await expect(badge).toHaveText('3');

      await view.context().setOffline(true);
      // The first expiry invalidates the aggregate unread count, but the latest message is still active.
      await expect(badge).toHaveCount(0, { timeout: 12000 });
      await expect(preview).toHaveText('Latest update', { timeout: 1000 });
      await shot('mobile-channel-preview-offline', view);
      await expect(preview).toHaveText('Awaiting update', { timeout: 12000 });

      await view.context().setOffline(false);
      await expect(preview).toHaveText('Morning handover', { timeout: 7000 });
      await expect(badge).toHaveText('1');
    } finally {
      await view.close();
      await db`delete from messages where channel_id = ${channel.id}`;
      await db`delete from channels where id = ${channel.id}`;
    }
  });

  await t.test('receipt API is idempotent and only marks submitted, active channel messages for its user', async () => {
    const own = await insert(1, 'API receipt');
    const unseen = await insert(1, 'Not in request');
    const anotherChannel = await insert(5, 'Foreign channel');
    const expired = await insert(1, 'Expired before acknowledgement');
    await db`update messages set expires_at=now()-interval '1 second' where id=${expired}`;
    /** @type {(messageIds: unknown) => Promise<Response>} */
    const post = messageIds => fetch(base + '/api/channels/1/reads?userId=3', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({messageIds})
    });
    const requested = [own, expired, anotherChannel];
    const attempts = await Promise.all([post(requested), post(requested)]);
    assert.deepEqual(attempts.map(r => r.status), [204, 204]);
    assert.deepEqual(await Promise.all([own, unseen, expired, anotherChannel].map(id => receipts(id, 3))),
      [1, 0, 0, 0]);
    assert.equal(await receipts(own, 1), 0);
    assert.equal((await post([0])).status, 400);
    const atLimit = Array.from({length: 500}, (_, i) => 500000 + i);
    assert.equal((await post(atLimit)).status, 204);
    assert.equal((await post([...atLimit, unseen])).status, 400);
    assert.equal(await receipts(unseen, 3), 0);
  });

  await t.test('mobile list and hidden tab preserve unread; displayed polls retry only the submitted IDs', async () => {
    const view = await browser.newPage({ viewport: {width: 390, height: 844} });
    try {
      // Headless Chromium exposes no native background-tab toggle. Dispatch the browser
      // visibility event against both DOM properties, exercising the actual app listener.
      await view.addInitScript(() => {
        let hidden = false;
        Object.defineProperty(document, 'hidden', { get: () => hidden });
        Object.defineProperty(document, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible' });
        /** @param {boolean} value @returns {void} */
        /** @type {TestWindow} */ (window).setReaderTabHidden = value => {
          hidden = value;
          document.dispatchEvent(new Event('visibilitychange'));
        };
      });
      const mobile = view.getByRole('navigation', { name: 'Channels', exact: true }).getByRole('button', {name: /General/});
      const original = await insert(1, 'Visible after mobile selection');
      let attempts = 0;
      /** @type {number[]} */
      let firstRequest;
      let queued;
      await view.route('**/channels/1/reads?*', async route => {
        const ids = route.request().postDataJSON().messageIds;
        if (!ids.includes(original)) return route.continue();
        attempts++;
        if (attempts === 1) {
          assert.equal(await receipts(original), 0);
          return route.fulfill({ status: 503, body: '' });
        }
        if (attempts === 2) {
          firstRequest = ids;
          // Commit new data after the retried snapshot, before the real receipt reaches PostgreSQL.
          queued = await insert(1, 'Arrived while marking');
          const response = await route.fetch();
          assert.equal(response.status(), 204);
          assert.equal(await receipts(original), 1);
          assert.equal(await receipts(queued), 0);
          return route.fulfill({response});
        }
        return route.continue();
      });
      await view.goto(base);
      await expect(mobile).toBeVisible();
      await expect.poll(() => mobile.locator('.badge').textContent()).toMatch(/^[1-9]/);
      await delay(4300);
      assert.equal(await receipts(original), 0);
      assert.equal(attempts, 0);
      await mobile.click();
      await expect(view.locator('article').getByText('Visible after mobile selection')).toBeVisible();
      await expect.poll(() => queued, {timeout: 11000}).toBeTruthy();
      assert(attempts >= 2);
      assert(firstRequest && !firstRequest.includes(queued));
      await expect(view.locator('article').getByText('Arrived while marking')).toBeVisible({timeout: 9000});
      await expect.poll(() => receipts(queued), {timeout: 9000}).toBe(1);
      assert.equal(await receipts(queued, 2), 0);
      await view.evaluate(() => /** @type {TestWindow} */ (window).setReaderTabHidden(true));
      const hidden = await insert(1, 'Background-tab receipt');
      await delay(4600);
      assert.equal(await receipts(hidden), 0);
      await view.evaluate(() => /** @type {TestWindow} */ (window).setReaderTabHidden(false));
      await expect(view.locator('article').getByText('Background-tab receipt')).toBeVisible({timeout: 9000});
      await expect.poll(() => receipts(hidden), {timeout: 9000}).toBe(1);
      await view.getByRole('button', {name:'← Channels'}).click();
      const listOnly = await insert(1, 'Unread while back on mobile list');
      await expect(mobile).toContainText('Unread while back on mobile list', {timeout: 9000});
      assert.equal(await receipts(listOnly), 0);
      await mobile.click();
      await expect.poll(() => receipts(listOnly), {timeout: 9000}).toBe(1);
    } finally { await view.close(); }
  });
  await t.test('returning to a mobile channel list keeps messages unread before the media query event', async () => {
    const view = await browser.newPage({ viewport: { width: 681, height: 844 } });
    try {
      await view.addInitScript(() => {
        let hidden = true;
        Object.defineProperty(document, 'hidden', { get: () => hidden });
        Object.defineProperty(document, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible' });
        /** @type {TestWindow} */ (window).setReaderTabHidden = value => {
          hidden = value;
          document.dispatchEvent(new Event('visibilitychange'));
        };
        // Keep real CSS and MediaQueryList.matches; hold the first change notification
        // so the test exercises the ordering where visibilitychange arrives first.
        const matchMedia = window.matchMedia.bind(window);
        window.matchMedia = query => {
          const media = matchMedia(query);
          if (query === '(max-width: 680px)') {
            media.addEventListener('change', event => event.stopImmediatePropagation(), { once: true });
          }
          return media;
        };
      });
      const content = 'Unread while the tab returns to the channel list';
      const id = await insert(1, content);
      await view.goto(base + '/reader');
      await expect(view.getByRole('button', { name: /General/ })).toContainText(content);
      await expect(view.getByRole('region', { name: 'Channel messages' })).toHaveCount(0);
      assert.equal(await receipts(id), 0);

      await view.setViewportSize({ width: 680, height: 844 });
      const channel = view.getByRole('navigation', { name: 'Channels', exact: true }).getByRole('button', { name: /General/ });
      await expect(channel).toBeVisible();
      await expect(view.getByRole('region', { name: 'Channel messages' })).toBeHidden();
      await view.evaluate(() => /** @type {TestWindow} */ (window).setReaderTabHidden(false));
      await view.waitForResponse(response => response.url().includes('/api/channels?') && response.ok());
      await expect(view).toHaveURL(base + '/reader');
      assert.equal(await receipts(id), 0);

      await channel.click();
      await expect(view.locator('article').getByText(content)).toBeVisible();
      await expect.poll(() => receipts(id)).toBe(1);
    } finally { await view.close(); }
  });
  await t.test('message creation validates content and TTL and persists the requested expiry', async () => {
    /** @type {(body: unknown, channel?: number) => Promise<Response>} */
    const post = (body, channel = 4) => fetch(base + '/api/channels/' + channel + '/messages', {
      method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(body)
    });
    const text = {type:'text', content:'API publication', ttlMinutes:1};
    for (const invalid of [
      {...text, content:''}, {...text, content:'x'.repeat(10001)},
      {...text, ttlMinutes:0}, {...text, ttlMinutes:43201}, {...text, ttlMinutes:1.5},
      {...text, type:'audio'}, {...text, type:'image', content:'data:text/html;base64,SGk='},
      {...text, type:'image', content:'data:image/png;base64,iVBORw0KGgo='}
    ]) {
      assert.equal((await post(invalid)).status, 400);
    }
    assert.equal((await post(text, 1000000)).status, 404);
    // Pad the supplied valid PNG with a complete ancillary tEXt chunk so both
    // byte-limit cases have identical, browser-decodable image content.
    const [image] = await db`select content from messages where id=10`;
    const png = Buffer.from(image.content.split(',')[1], 'base64');
    /** @type {(size: number) => string} */
    const sizedImage = size => {
      const chunk = Buffer.alloc(size - png.length, 97);
      chunk.writeUInt32BE(chunk.length - 12);
      chunk.write('tEXtNote', 4);
      chunk[12] = 0;
      chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
      return 'data:image/png;base64,' + Buffer.concat([png.subarray(0,-12), chunk, png.subarray(-12)]).toString('base64');
    };
    const imageLimit = 2 * 1024 * 1024;
    assert.equal((await post({...text, type:'image', content:sizedImage(imageLimit)})).status, 201);
    assert.equal((await post({...text, type:'image', content:sizedImage(imageLimit + 1)})).status, 400);
    const before = Date.now();
    const response = await post(text);
    assert.equal(response.status, 201);
    const {id} = await response.json();
    assert(Number.isInteger(id) && id > 0);
    const [persisted] = await db`select channel_id, type, content, created_at, expires_at from messages where id=${id}`;
    assert.equal(persisted.channel_id, 4);
    assert.equal(persisted.content, text.content);
    assert.equal(persisted.type, 'text');
    assert.equal(+persisted.expires_at - persisted.created_at, 60_000);
    assert(persisted.created_at.getTime() >= before - 5000);
    assert.equal((await post({...text, content:'x'.repeat(10000), ttlMinutes:43200})).status, 201);
  });

  await t.test('compose UI publishes text and image, reports save errors, and never reads a hidden channel', async () => {
    const view = await browser.newPage({viewport:{width:1280, height:800}});
    const background = await insert(1, 'Unseen while composing');
    try {
      let receiptRequests = 0;
      let feedRequests = 0;
      view.on('request', r => {
        if (r.method()==='POST' && r.url().includes('/reads?')) receiptRequests++;
        if (r.method()==='GET' && /\/channels\/\d+\/messages\?/.test(r.url())) feedRequests++;
      });
      const nav = view.getByRole('navigation', {name:'Application navigation', exact:true});
      /** @type {(name: string) => Locator} */
      const field = name => {
        if (name === 'Image') return view.locator('input[type=file]');
        const role = {Channel:'combobox', 'Message type':'combobox', Message:'textbox',
          'Expires after (minutes)':'spinbutton'}[name];
        return view.getByRole(role, {name, exact:true});
      };
      const submit = view.getByRole('button', {name:'Send message', exact:true});
      const sent = view.locator('form').getByRole('status');
      /** @type {() => Promise<number>} */
      const publish = async () => {
        const response = view.waitForResponse(r => r.url().endsWith('/api/channels/5/messages') && r.request().method()==='POST');
        await submit.click();
        const result = await response;
        assert.equal(result.status(), 201);
        const {id} = await result.json();
        await expect(sent).toContainText('Message sent to Random.');
        return id;
      };

      await view.route('**/api/channels?*', route => route.fulfill({ status:503, body:'' }), {times:1});
      await view.goto(base + '/admin');
      await expect(view.locator('form').getByRole('status')).toContainText('Channel updates unavailable');
      await expect(submit).toBeDisabled();
      await expect(submit).toBeEnabled({timeout: 7500});
      await expect(nav.getByRole('button', {name:'Compose'})).toHaveAttribute('aria-current','page');
      await expect(field('Message type')).toHaveValue('text');
      await field('Channel').selectOption({label:'Random'});
      await field('Message').fill('Shift handover is ready.');
      await field('Expires after (minutes)').fill('7');
      await shot('desktop-compose', view);
      await view.route('**/api/channels/5/messages', route => route.fulfill({status:503,body:''}), {times:1});
      await submit.click();
      await expect(view.getByRole('alert')).toBeVisible();
      await expect(field('Message')).toHaveValue('Shift handover is ready.');
      const textId = await publish();
      const [text] = await db`select channel_id, type, content, created_at, expires_at from messages where id=${textId}`;
      assert.equal(text.channel_id, 5);
      assert.equal(text.type, 'text');
      assert.equal(text.content, 'Shift handover is ready.');
      assert.equal(+text.expires_at-text.created_at, 7*60_000);

      await view.setViewportSize({width:390,height:844});
      await field('Message type').selectOption('image');
      await expect(sent).toHaveCount(0);
      const [sample] = await db`select content from messages where id=10`;
      await field('Image').setInputFiles({
        name:'shift-chart.png', mimeType:'image/png', buffer:Buffer.from(sample.content.split(',')[1], 'base64')
      });
      await field('Expires after (minutes)').fill('15');
      assert(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot('mobile-compose', view);
      const imageId = await publish();
      const [image] = await db`select channel_id,type, content,created_at,expires_at from messages where id=${imageId}`;
      assert.equal(image.channel_id, 5);
      assert.equal(image.type, 'image');
      assert.equal(image.content, sample.content);
      assert.equal(+image.expires_at-image.created_at,15*60_000);
      assert.equal(receiptRequests, 0);
      assert.equal(feedRequests, 0);
      assert.equal(await receipts(background), 0);
      assert.equal(await receipts(textId), 0);
      assert.equal(await receipts(imageId), 0);

      await nav.getByRole('button',{name:'Reader'}).focus();
      await view.keyboard.press('Enter');
      await expect(view).toHaveURL(/\/reader$/);
      await expect(nav.getByRole('button', {name:'Reader'})).toHaveAttribute('aria-current','page');
      await view.getByRole('navigation',{name:'Channels',exact:true}).getByRole('button',{name:/Random/}).click();
      await expect(view.locator('article').getByText(text.content)).toBeVisible();
      const publishedImage = view.locator('article img').last();
      await expect(publishedImage).toBeVisible();
      await expect.poll(() => publishedImage.evaluate(el => /** @type {HTMLImageElement} */ (el).naturalWidth)).toBe(160);
      await expect.poll(() => receipts(imageId)).toBe(1);
      await expect(view).toHaveURL(/\/reader\/5$/);
      await view.goBack();
      await expect(view).toHaveURL(/\/reader$/);
      await expect(view.getByRole('navigation', {name:'Channels',exact:true})).toBeVisible();
      await view.goBack();
      await expect(view).toHaveURL(/\/admin$/);
      await expect(submit).toBeVisible();
      await view.goForward();
      await expect(view).toHaveURL(/\/reader$/);
      await view.goForward();
      await expect(view).toHaveURL(/\/reader\/5$/);
      await expect(view.getByRole('region', {name:'Channel messages'}).getByRole('heading', {name:'Random'})).toBeVisible();
      await expect(view.getByRole('navigation', {name:'Channels',exact:true})).toBeHidden();
    } finally { await view.close(); }
  });
  await t.test('Compose validates the active draft and publishes only once during a pending send', async () => {
    const view = await browser.newPage();
    const pending = Promise.withResolvers();
    try {
      const form = view.locator('form');
      const channel = form.getByRole('combobox', {name:'Channel', exact:true});
      const type = form.getByRole('combobox', {name:'Message type'});
      const message = form.getByRole('textbox', {name:'Message', exact:true});
      const lifetime = form.getByRole('spinbutton');
      const send = form.getByRole('button', {name:'Send message'});
      const content = 'Review the revised layout.';
      let publications = 0;
      view.on('request', request => {
        if (request.method() === 'POST' && request.url().endsWith('/messages')) publications++;
      });

      await view.goto(base + '/admin');
      await channel.selectOption({label:'Design'});
      await message.fill('   ');
      await send.click();
      await expect(form.getByRole('alert')).toHaveText('Enter a message with more than whitespace.');
      await expect(message).toBeFocused();
      await expect(message).toHaveAttribute('aria-invalid', 'true');
      await expect(message).toHaveAccessibleDescription('Enter a message with more than whitespace.');
      await message.fill(content);
      await type.selectOption('image');
      await expect(send).toBeDisabled();
      await type.selectOption('text');
      await expect(message).toHaveValue(content);
      for (const [value, error] of [
        ['', 'Enter a lifetime.'],
        ['1.5', 'Use whole minutes.'],
        ['0', 'Use at least one minute.'],
        ['43201', 'The lifetime is too long.'],
      ]) {
        await lifetime.fill(value);
        await send.click();
        await expect(form.getByRole('alert')).toHaveText(error);
        await expect(lifetime).toBeFocused();
        await expect(lifetime).toHaveAccessibleDescription(error);
      }
      assert.equal(publications, 0);

      await lifetime.fill('7');
      await view.route('**/api/channels/3/messages', async route => {
        await pending.promise;
        await route.continue();
      });
      await send.click();
      await expect.poll(() => publications).toBe(1);
      await expect(channel).toBeDisabled();
      await form.evaluate(element => /** @type {HTMLFormElement} */ (element).requestSubmit());
      await view.route('**/api/channels?*', async route => {
        const snapshot = await api(listApi);
        await route.fulfill({ json: { ...snapshot, items: snapshot.items.filter(item => item.id !== 3) } });
      });
      await expect(channel).toHaveValue('1', {timeout: 7500});
      pending.resolve();
      await expect(form.getByRole('status')).toHaveText('Message sent to Design.');
      assert.equal(publications, 1);
      await expect(message).toHaveValue('');
      await expect(channel).toHaveValue('1');
      await expect(type).toHaveValue('text');
      await expect(lifetime).toHaveValue('7');
      await expect(form.getByRole('alert')).toHaveCount(0);
      const rows = await db`select id from messages where channel_id = 3 and content = ${content}`;
      assert.equal(rows.length, 1);
    } finally {
      pending.resolve();
      await view.close();
    }
  });

  await t.test('Compose keeps controls in place through validation, failed delivery and successful resets', async () => {
    const [sample] = await db`select content from messages where id=10`;
    const png = Buffer.from(sample.content.split(',')[1], 'base64');
    for (const width of [320, 390, 1280]) {
      const view = await browser.newPage({viewport: {width, height: 844}});
      try {
        const form = view.locator('form');
        const type = form.getByRole('combobox', {name:'Message type'});
        const send = form.getByRole('button', {name:'Send message'});
        const message = form.getByRole('textbox');
        const lifetime = form.getByRole('spinbutton');
        // Measure in form coordinates so keyboard focus may scroll an off-screen field into view.
        /** @returns {Promise<number[][]>} */
        const positions = () => form.evaluate(element => {
          const origin = element.getBoundingClientRect();
          return [...element.querySelectorAll('select, textarea, input[type=number], button')].map(control => {
            const box = control.getBoundingClientRect();
            return [box.x - origin.x, box.y - origin.y, box.width, box.height];
          });
        });

        await view.goto(base + '/admin');
        await expect(send).toBeEnabled();
        await view.evaluate(() => document.fonts.ready);
        const textPositions = await positions();
        await message.fill('   ');
        await lifetime.fill('');
        await send.click();
        await expect(form.getByRole('alert')).toHaveCount(2);
        assert.deepEqual(await positions(), textPositions, 'validation at ' + width);
        await message.fill('Testing feedback positions');
        await lifetime.fill('10');
        await view.route('**/api/channels/1/messages', route => route.fulfill({status:503, body:''}), {times:1});
        await send.click();
        await expect(form.getByRole('alert')).toContainText('confirmed');
        assert.deepEqual(await positions(), textPositions, 'failed send at ' + width);
        await send.click();
        await expect(form.getByRole('status')).toHaveText('Message sent to General.');
        assert.deepEqual(await positions(), textPositions, 'successful send at ' + width);

        await type.selectOption('image');
        const imagePositions = await positions();
        const file = form.locator('input[type=file]');
        await file.setInputFiles({name:'invalid.txt', mimeType:'text/plain', buffer:Buffer.from('invalid')});
        await expect(form.getByRole('alert')).toContainText('PNG');
        assert.deepEqual(await positions(), imagePositions, 'rejected image at ' + width);
        await file.setInputFiles({name:'long-report-'.repeat(8) + '.png', mimeType:'image/png', buffer:png});
        await expect(form.getByRole('button', {name:'Replace image'})).toBeVisible();
        assert.deepEqual(await positions(), imagePositions, 'selected image at ' + width);
        const filename = form.locator('summary');
        await filename.focus();
        await filename.press('Enter');
        await expect(form.locator('details[open] p')).toContainText('long-report-'.repeat(8) + '.png');
        assert.deepEqual(await positions(), imagePositions, 'expanded filename at ' + width);
        await filename.press('Enter');
        await send.click();
        await expect(form.getByRole('status')).toHaveText('Message sent to General.');
        assert.deepEqual(await positions(), imagePositions, 'image reset at ' + width);
      } finally {
        await view.close();
      }
    }
  });

  await t.test('Send message keeps 24px between each edge and its label at both viewport widths', async () => {
    const view = await browser.newPage({deviceScaleFactor: 2});
    try {
      await view.goto(base + '/admin');
      const submit = view.getByRole('button', {name:'Send message', exact:true});
      await expect(submit).toBeEnabled();
      for (const width of [390, 1280]) {
        await view.setViewportSize({width, height:844});
        await submit.scrollIntoViewIfNeeded();
        await view.evaluate(() => document.fonts.ready);
        const box = await submit.evaluate(button => {
          const label = document.createRange();
          label.selectNodeContents(button.querySelector('span'));
          const text = label.getBoundingClientRect();
          const bounds = button.getBoundingClientRect();
          return {left:text.left - bounds.left, right:bounds.right - text.right,
            height:bounds.height, x:bounds.x, y:bounds.y, width:bounds.width};
        });
        assert.deepEqual([box.left, box.right, box.height], [24, 24, 48], 'button and text bounds at ' + width + 'px');
        if (width === 1280 && process.env.QP_CAPTURE) {
          const margin = 12;
          await view.screenshot({path:process.env.QP_CAPTURE + '/send-message-button.png', scale:'device',
            clip:{x:box.x-margin, y:box.y-margin, width:box.width+2*margin, height:box.height+2*margin}});
        }
      }
      const brand = view.getByRole('complementary').getByText('Channel reader', {exact:true});
      await expect(brand).toBeVisible();
      await expect(view.getByText('Twig', {exact:true})).toHaveCount(0);
      await view.getByRole('navigation', {name:'Application navigation'}).getByRole('button', {name:'Reader'}).click();
      await expect(view.getByRole('heading', {name:'Reader',exact:true})).toBeVisible();
      await expect(brand).toBeVisible();
      await expect(view.getByText('Twig', {exact:true})).toHaveCount(0);
    } finally { await view.close(); }
  });
  await t.test('image picker uses the same keyboard-accessible field in English and Russian browsers', async () => {
    const [sample] = await db`select content from messages where id=10`;
    const png = Buffer.from(sample.content.split(',')[1], 'base64');
    const longName = 'regional-capacity-forecast-2026-12-23-consolidated-production-and-maintenance-schedule.png';
    const english = {};
    for (const locale of ['en-US', 'ru-RU']) {
      const view = await browser.newPage({locale, viewport:{width:390,height:844}, deviceScaleFactor:2});
      // Keep Playwright's chooser interception active between the two keyboard actions.
      let openedChoosers = 0;
      view.on('filechooser', () => { openedChoosers++; });
      try {
        await view.goto(base + '/admin');
        await view.getByRole('combobox', {name:'Channel',exact:true}).selectOption({label:'Random'});
        await view.getByRole('combobox', {name:'Message type'}).selectOption('image');
        const group = view.getByRole('group', {name:'Image',exact:true});
        const preview = group.getByRole('img', {name:'Selected image preview'});
        const choose = group.getByRole('button', {name:'Choose image',exact:true});
        const replace = group.getByRole('button', {name:'Replace image',exact:true});
        const send = view.getByRole('button',{name:'Send message',exact:true});
        await expect(choose).toBeVisible();
        await expect(group.locator('input[type=file]')).toBeHidden();
        await expect(preview).toHaveCount(0);
        await expect(send).toBeDisabled();
        await view.evaluate(() => document.fonts.ready);
        assert.equal(await view.evaluate(() => navigator.language), locale);
        // Same pixels in both locales demonstrate that native file-input text stays off screen.
        /** @type {(state: string) => Promise<void>} */
        const compareLocales = async state => {
          const image = await group.screenshot({animations:'disabled'});
          if (locale === 'en-US') english[state] = image;
          else assert(image.equals(english[state]), state + ' picker differs between en-US and ru-RU');
        };
        await compareLocales('empty');

        /** @type {(state: string) => Promise<void>} */
        const capture = async state => {
          if (locale !== 'en-US' || !process.env.QP_CAPTURE) return;
          await group.scrollIntoViewIfNeeded();
          const box = await group.boundingBox();
          const margin = 12;
          await view.screenshot({path:process.env.QP_CAPTURE + '/mobile-image-' + state + '.png', scale:'device',
            clip:{x:box.x-margin,y:box.y-margin,width:box.width+2*margin,height:box.height+2*margin}});
        };
        /** @type {(control: Locator, name: string, mimeType: string, buffer: Buffer) => Promise<void>} */
        const keyboardFile = async (control, name, mimeType, buffer) => {
          await control.focus();
          await expect(control).toBeFocused();
          const event = view.waitForEvent('filechooser');
          await control.press('Enter');
          const chooser = await event;
          assert.equal(chooser.isMultiple(), false);
          await chooser.setFiles({name,mimeType,buffer});
        };
        await capture('empty');
        const fileInput = group.locator('input[type=file]');
        await fileInput.setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('not an image')});
        await expect(group.getByRole('alert')).toContainText('PNG');
        await expect(send).toBeDisabled();
        await keyboardFile(choose, 'first.png', 'image/png', png);
        await expect(group.getByText('first.png', {exact:true})).toBeVisible();
        await expect.poll(() => preview.evaluate(img => /** @type {HTMLImageElement} */ (img).naturalWidth)).toBe(160);
        await expect(send).toBeEnabled();
        await fileInput.setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('incomplete')});
        await expect(group.getByRole('alert')).toContainText('could not be opened');
        await expect(send).toBeDisabled();
        await expect(preview).toHaveCount(0);
        await expect(group.getByText('first.png', {exact:true})).toHaveCount(0);
        await fileInput.setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:png});
        await expect(replace).toBeVisible();
        await keyboardFile(replace, longName, 'image/png', png);
        assert.equal(openedChoosers, 2);
        await expect(group.getByText(longName, {exact:true})).toBeVisible();
        await expect(group.getByRole('alert')).toHaveCount(0);
        assert.deepEqual(await preview.evaluate(element => {
          const img = /** @type {HTMLImageElement} */ (element);
          return [img.naturalWidth,img.naturalHeight];
        }), [160,90]);
        assert(await group.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        assert(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await compareLocales('selected');
        await capture('selected');
        await view.setViewportSize({width:320,height:844});
        const thumb = await preview.boundingBox();
        const filename = await group.getByText(longName, {exact:true}).boundingBox();
        assert(filename.x >= thumb.x + thumb.width, '320px filename sits beside thumbnail');
        assert(filename.y < thumb.y + thumb.height && thumb.y < filename.y + filename.height);
        assert(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await view.setViewportSize({width:390,height:844});
        await send.click();
        await expect(view.locator('form').getByRole('status')).toContainText('Message sent to Random.');
        await expect(choose).toBeVisible();
        await expect(send).toBeDisabled();
        await expect(preview).toHaveCount(0);
        await expect(group.getByText(longName, {exact:true})).toHaveCount(0);
        await expect(group.locator('input[type=file]')).toHaveValue('');
      } finally { await view.close(); }
    }
  });
  await t.test('channel URLs open the requested feed directly and preserve selection on reload and history navigation', async () => {
    const view = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const feedRequests = [];
    view.on('request', request => {
      const match = /\/channels\/(\d+)\/(?:messages|reads)$/.exec(new URL(request.url()).pathname);
      if (match) feedRequests.push(Number(match[1]));
    });
    try {
      const id = await insert(3, 'Open this specific channel from a shared link');
      assert.equal((await view.goto(base + '/reader/3?id=1')).status(), 200);
      await expect(view.getByRole('heading', { name: 'Design' })).toBeVisible();
      await expect(view.locator('article').getByText('Open this specific channel from a shared link')).toBeVisible();
      await expect.poll(() => receipts(id)).toBe(1);
      assert.deepEqual([...new Set(feedRequests)], [3]);
      assert.equal((await view.reload()).status(), 200);
      await expect(view.getByRole('heading', { name: 'Design' })).toBeVisible();
      await view.getByRole('button', { name: '← Channels' }).click();
      await expect(view).toHaveURL(base + '/reader');
      await expect(view.getByRole('navigation', { name: 'Channels', exact: true })).toBeVisible();
      await view.goBack();
      await expect(view.getByRole('heading', { name: 'Design' })).toBeVisible();
      assert.equal((await view.goto(base + '/admin')).status(), 200);
      await expect(view.getByRole('button', { name: 'Send message' })).toBeVisible();
      assert.equal((await view.reload()).status(), 200);
    } finally { await view.close(); }
  });

  await t.test('only the channel path segment selects a feed or marks it read', async () => {
    const view = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const requested = [];
    view.on('request', request => {
      const match = /\/channels\/(\d+)\/(?:messages|reads)$/.exec(new URL(request.url()).pathname);
      if (match) requested.push(Number(match[1]));
    });
    try {
      const general = await insert(1, 'Keep this unread while navigating on mobile');
      const announcements = await insert(2, 'Matrix parameters must not select this channel');
      for (const path of ['/reader/3;id=1', '/reader/%33']) {
        const design = await insert(3, 'Read the requested channel at ' + path);
        requested.length = 0;
        assert.equal((await view.goto(base + path)).status(), 200);
        await expect(view.getByRole('heading', { name: 'Design' })).toBeVisible();
        await expect.poll(() => receipts(design)).toBe(1);
        assert.deepEqual([...new Set(requested)], [3]);
      }
      requested.length = 0;
      assert.equal((await view.goto(base + '/reader;id=2')).status(), 200);
      await expect(view.getByRole('navigation', { name: 'Channels', exact: true })).toBeVisible();
      await expect(view.getByRole('heading', { name: 'Announcements' })).toBeHidden();
      assert.equal(requested.includes(2), false);
      assert.equal(await receipts(general), 0);
      assert.equal(await receipts(announcements), 0);
    } finally { await view.close(); }
  });

  await t.test('all screens share the root shell and one outlet inside main', async () => {
    const view = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await view.goto(base + '/unknown');
      const header = await view.getByRole('banner').elementHandle();
      const controls = await view.locator('header > reader-appearance-controls').elementHandle();
      const nav = view.getByRole('navigation', { name: 'Application navigation' });
      const outlet = view.locator('app-root main router-outlet');
      for (const title of ['Page not found', 'Compose', 'Reader']) {
        if (title !== 'Page not found') await nav.getByRole('button', { name: title, exact: true }).click();
        await expect(view.locator('h1')).toHaveText(title);
        await expect(view.locator('router-outlet')).toHaveCount(1);
        await expect(outlet).toHaveCount(1);
        assert(await header.evaluate(element => element.isConnected));
        assert(await controls.evaluate(element => element.isConnected));
      }
    } finally { await view.close(); }
  });

  for (const reducedMotion of ['no-preference', 'reduce']) {
    await t.test(`the first click reaches Compose during 300 ms page fades (reduced motion: ${reducedMotion})`, async () => {
      const view = await browser.newPage({ viewport: { width: 1280, height: 844 }, reducedMotion });
      try {
        await view.addInitScript(() => {
          const start = document.startViewTransition.bind(document);
          document.startViewTransition = options => {
            const root = document.documentElement;
            root.dataset.starts = String(Number(root.dataset.starts ?? 0) + 1);
            const transition = start(options);
            transition.ready.then(() => {
              if (location.pathname !== '/admin') return;
              const content = document.querySelector('.layout__content');
              const fades = document.getAnimations().filter(animation =>
                animation.effect.getKeyframes().some(frame => frame.opacity !== undefined)
              );
              root.dataset.fades = JSON.stringify(fades.map(({ effect }) => ({
                target: effect.target === content ? 'content' : effect.pseudoElement,
                duration: effect.getTiming().duration,
                opacity: effect.getKeyframes().map(frame => frame.opacity),
              })));
              // Hold the real frame so a slow test runner can still deliver a trusted mouse event.
              const running = document.getAnimations().filter(({ effect }) => effect.pseudoElement || effect.target === content);
              for (const animation of running) animation.pause();
              let finished = false;
              transition.finished.then(() => { finished = true; });
              document.addEventListener('pointerdown', event => {
                root.dataset.firstClick = String(event.isTrusted && !finished && event.target === document.querySelector('form select'));
                for (const animation of running) animation.play();
              }, { once: true, capture: true });
            }, error => { root.dataset.transitionError = String(error); });
            return transition;
          };
        });
        await view.goto(base + '/reader/1');
        await expect(view.getByRole('heading', { name: 'General' })).toBeVisible();
        const root = view.locator('html');
        await expect(root).not.toHaveAttribute('data-starts');
        await view.getByRole('button', { name: 'Compose', exact: true }).click();
        await expect(root).toHaveAttribute('data-fades', /./);
        const fades = JSON.parse(await root.getAttribute('data-fades'));
        for (const [target, opacity] of [
          ['::view-transition-old(reader-heading)', ['1', '0']],
          ['::view-transition-new(reader-heading)', ['0', '1']],
          ['content', ['0', '1']],
        ]) {
          assert(fades.some(fade => fade.target === target && fade.duration === 300 &&
            JSON.stringify(fade.opacity) === JSON.stringify(opacity)), JSON.stringify(fades));
        }
        const channel = view.getByRole('combobox', { name: 'Channel', exact: true });
        const bounds = await channel.boundingBox();
        await view.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await expect(root).toHaveAttribute('data-first-click', 'true');
        await expect(channel).toBeFocused();
        await view.keyboard.press('Escape');
        await expect(root).not.toHaveClass(/reader-page-enter/);
        await view.getByRole('button', { name: 'Reader', exact: true }).click();
        await expect(view).toHaveURL(base + '/reader/1');
        await expect(root).toHaveAttribute('data-starts', '2');
        await expect(root).not.toHaveClass(/reader-page-enter/);
        await view.getByRole('button', { name: /Design/ }).click();
        await expect(view).toHaveURL(base + '/reader/3');
        await view.goBack();
        await expect(view).toHaveURL(base + '/reader/1');
        await expect(root).toHaveAttribute('data-starts', '2');
        await expect(root).not.toHaveAttribute('data-transition-error');
      } finally { await view.close(); }
    });
  }

  await t.test('switching channels keeps the workspace steady while the new feed appears', async () => {
    const view = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
    try {
      const designFeed = await api('/api/channels/3/messages?userId=1');
      await view.route('**/channels/3/messages?*', route => route.fulfill({ json: designFeed }), { times: 1 });
      await view.goto(base + '/reader/1');
      await expect(view.locator('.stream')).toBeVisible();
      const design = view.getByRole('navigation', { name: 'Channels', exact: true })
        .getByRole('button', { name: /Design/ });
      await view.evaluate(() => {
        const root = document.documentElement;
        const observer = new MutationObserver(records => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (node.textContent?.includes('Loading messages…')) root.dataset.loadingMounted = 'true';
            }
          }
        });
        observer.observe(document.querySelector('main'), { childList: true, subtree: true });
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = options => {
          root.dataset.workspaceCapture = 'true';
          return start(options);
        };
        document.addEventListener('animationstart', event => {
          if (event.target instanceof HTMLElement && event.target.matches('.stream.feed-enter')) {
            root.dataset.streamEntered = 'true';
          }
        });
      });
      await design.click();
      await expect(view).toHaveURL(base + '/reader/3');
      await expect(view.locator('.feed h2')).toHaveText('Design');
      const image = view.locator('.feed img').first();
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate(element => element.naturalWidth)).toBeGreaterThan(0);
      await expect(view.locator('html')).toHaveAttribute('data-stream-entered', 'true');
      await expect(view.locator('html')).not.toHaveAttribute('data-workspace-capture');
      await expect(view.locator('html')).not.toHaveAttribute('data-loading-mounted');
    } finally { await view.close(); }
  });

  await t.test('a delayed channel feed fades in once and respects reduced motion', async () => {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const view = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion });
      const response = Promise.withResolvers();
      try {
        await view.addInitScript(() => {
          document.addEventListener('animationstart', event => {
            if (!(event.target instanceof HTMLElement)) return;
            if (event.target.matches('.feed-enter, .loading-leave')) {
              document.documentElement.dataset.feedAnimations =
                (document.documentElement.dataset.feedAnimations ?? '') + (event.target.matches('.stream') ? 'enter ' : 'leave ');
            }
          });
        });
        await view.route('**/channels/3/messages?*', async route => {
          await response.promise;
          await route.continue();
        }, { times: 1 });
        await view.goto(base + '/reader/3');
        const loading = view.getByText('Loading messages…', { exact: true });
        await expect(loading).toBeVisible();
        response.resolve();
        await expect(view.locator('.stream article').first()).toBeVisible();
        await expect(loading).toHaveCount(0);
        const animations = () => view.evaluate(() => (document.documentElement.dataset.feedAnimations ?? '').trim().split(/\s+/).filter(Boolean).sort());
        const expected = reducedMotion === 'reduce' ? [] : ['enter', 'leave'];
        await expect.poll(animations).toEqual(expected);
        await view.waitForResponse(r => r.url().includes('/channels/3/messages?') && r.ok());
        assert.deepEqual(await animations(), expected);
      } finally {
        response.resolve();
        await view.close();
      }
    }
  });

  await t.test('Back to Reader restores the active desktop channel URL without an extra history entry', async () => {
    const view = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await view.goto(base + '/missing/page');
      const backToReader = view.getByRole('link', { name: 'Back to Reader' });
      await expect(backToReader).toHaveAttribute('href', '/reader');
      await backToReader.click();
      await expect(view).toHaveURL(base + '/reader/1');
      await expect(view.getByRole('heading', { name: 'General' })).toBeVisible();
      await view.getByRole('navigation', { name: 'Channels', exact: true })
        .getByRole('button', { name: /Design/ }).click();
      await expect(view).toHaveURL(base + '/reader/3');
      await view.evaluate(() => history.go(-2));
      await expect(backToReader).toBeVisible();
      await backToReader.click();
      await expect(view).toHaveURL(base + '/reader/3');
      await expect(view.getByRole('heading', { name: 'Design' })).toBeVisible();
      await view.reload();
      await expect(view.getByRole('heading', { name: 'Design' })).toBeVisible();
      await view.goBack();
      await expect(view).toHaveURL(base + '/missing/page');
      await expect(backToReader).toBeVisible();
      await view.goForward();
      await expect(view).toHaveURL(base + '/reader/3');
    } finally { await view.close(); }
  });

  await t.test('unknown pages and channels return a navigable 404, while API and missing assets retain their responses', async () => {
    for (const path of ['/api/does-not-exist', '/missing.js', '/media/missing.woff2']) {
      const response = await fetch(base + path, { headers: { accept: 'text/html' } });
      assert.equal(response.status, 404);
      assert.doesNotMatch(response.headers.get('content-type') ?? '', /text\/html/);
    }
    const view = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const requestedFeeds = [];
    view.on('request', request => {
      if (/\/channels\/\d+\/(?:reads|messages)$/.test(new URL(request.url()).pathname)) requestedFeeds.push(request.url());
    });
    try {
      const heading = view.getByRole('heading', { name: '404 · Page not found' });
      for (const path of ['/missing/page', '/reader/0', '/reader/03', '/reader/nope', '/reader/1.5', '/reader/2147483648', '/reader/2147483647']) {
        assert.equal((await view.goto(base + path)).status(), 404, path);
        await expect(heading).toBeVisible();
        await expect(view).toHaveTitle('Page not found');
        await expect(view.locator('h1')).toHaveText('Page not found');
        await expect(view).toHaveURL(base + path);
      }
      assert.equal(requestedFeeds.length, 0);
      await view.goto(base + '/missing/page');
      for (const [width, height, screenshot] of [[1280, 800, 'desktop-not-found'], [390, 844, 'mobile-not-found']]) {
        await view.setViewportSize({ width, height });
        const card = await view.locator('app-not-found ui-card').boundingBox();
        const main = await view.getByRole('main').boundingBox();
        assert(Math.abs(card.x + card.width / 2 - main.x - main.width / 2) <= 1, screenshot + ' horizontal center');
        assert(Math.abs(card.y + card.height / 2 - main.y - main.height / 2) <= 1, screenshot + ' vertical center');
        await shot(screenshot, view);
      }
      await view.getByRole('link', { name: 'Back to Reader' }).click();
      await expect(view).toHaveURL(base + '/reader');
      await expect(view.getByRole('navigation', { name: 'Channels', exact: true })).toBeVisible();
      await view.goBack();
      await expect(heading).toBeVisible();
    } finally { await view.close(); }
  });
});
