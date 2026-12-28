import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, expect } from '@playwright/test';

let browser;
before(async () => {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || (existsSync(chromium.executablePath()) ? undefined : 'chrome')
  });
});
after(async () => browser?.close());

const url = 'http://reader.test/reader/1';
const epoch = Date.UTC(2026, 0, 1);
const time = ms => new Date(epoch + ms).toISOString();
const message = (id, unread = true, ttl = 60_000) => ({
  id, type: 'text', content: 'Entry ' + id, unread, createdAt: time(id - 1000), expiresAt: time(ttl)
});
const channel = (latest, nextExpiry = latest.expiresAt) => ({
  id: 1, name: 'General', latest, unread: Number(latest.unread), nextExpiry
});
const snapshot = (route, items, ms = 0) => route.fulfill({ json: { now: time(ms), items } });

// Serve the compiled app and control the order of API responses without touching the database.
async function reader(t) {
  const view = await browser.newPage({ viewport: { width: 390, height: 844 } });
  t.after(() => view.close());
  await view.clock.install({ time: epoch });
  await view.route('http://reader.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/reader/1') return route.fulfill({ path: 'dist/web/browser/index.html' });
    if (path === '/main.js' || path === '/styles.css') return route.fulfill({ path: 'dist/web/browser' + path });
    return route.abort();
  });
  await view.route('**/api/channels?*', route => snapshot(route, [channel(message(1))]));
  return view;
}

async function holdFirstReceipt(view) {
  const batches = [];
  const first = Promise.withResolvers();
  await view.route('**/channels/1/reads?*', async route => {
    batches.push(route.request().postDataJSON().messageIds);
    if (batches.length === 1) await first.promise;
    await route.fulfill({ status: 204 });
  });
  return { batches, release: first.resolve };
}

async function leave(view) {
  await view.getByRole('button', { name: '← Channels' }).click();
  await expect(view.locator('article')).toHaveCount(0);
}

test('all displayed messages are queued in batches before leaving the channel', async t => {
  const view = await reader(t);
  const items = Array.from({ length: 501 }, (_, i) => message(i + 1));
  const { batches, release } = await holdFirstReceipt(view);
  await view.route('**/channels/1/messages?*', route => snapshot(route, items));
  await view.goto(url);
  await expect(view.locator('article')).toHaveCount(501);
  await expect.poll(() => batches.length).toBe(1);
  await leave(view);
  assert.equal(batches.length, 1);
  release();
  await expect.poll(() => batches.length).toBe(2);
  assert.deepEqual(batches, [items.slice(0, 500).map(item => item.id), [501]]);
});

for (const lateResponse of [false, true]) {
  test(lateResponse ? 'a stale poll cannot undo a confirmed read' : 'messages shown during a write survive closing the feed', async t => {
    const view = await reader(t);
    const { batches, release } = await holdFirstReceipt(view);
    const second = Promise.withResolvers();
    let polls = 0;
    await view.route('**/channels/1/messages?*', async route => {
      if (++polls === 1) {
        // Start the POST halfway between polls, within the 3.5 second request timeout.
        await view.clock.fastForward(2000);
        return snapshot(route, [message(1)]);
      }
      if (lateResponse) await second.promise;
      return snapshot(route, [message(1), message(2)], 4000);
    });
    await view.goto(url);
    await expect.poll(() => batches.length).toBe(1);
    await view.clock.fastForward(2100);
    await expect.poll(() => polls).toBe(2);
    if (lateResponse) {
      const refreshed = view.waitForRequest('**/api/channels?*');
      release();
      await refreshed;
      second.resolve();
    } else {
      await expect(view.locator('article').last()).toContainText('Entry 2');
      await leave(view);
      assert.equal(batches.length, 1);
      release();
    }
    await expect.poll(() => batches).toEqual([[1], [2]]);
  });
}

for (const open of [false, true]) {
  test('a newer preview survives expiry in a stale ' + (open ? 'open' : 'closed') + ' feed', async t => {
    const view = await reader(t);
    const old = message(1, false, 6000);
    const fresh = message(2);
    let lists = 0;
    await view.route('**/api/channels?*', route => ++lists === 1
      ? snapshot(route, [channel(old)])
      : snapshot(route, [channel(fresh, old.expiresAt)], 4000));
    await view.route('**/channels/1/messages?*', route => snapshot(route, [old]));
    await view.goto(url);
    await expect(view.locator('article')).toContainText('Entry 1');
    if (!open) await leave(view);
    const row = view.locator('nav[aria-label="Channels"]');
    await view.clock.fastForward(4100);
    await expect(row.locator('small')).toHaveText('Entry 2');
    await expect(row.locator('.badge')).toHaveText('1');
    await view.clock.fastForward(2300);
    await expect(row.locator('.badge')).toHaveCount(0);
    await expect(row.locator('small')).toHaveText('Entry 2');
  });
}

test('a failed batch does not stop queued writes or acknowledge the failed IDs', async t => {
  const view = await reader(t);
  const items = Array.from({ length: 501 }, (_, i) => message(i + 1));
  const batches = [];
  await view.route('**/channels/1/messages?*', route => snapshot(route, items));
  await view.route('**/channels/1/reads?*', route => {
    batches.push(route.request().postDataJSON().messageIds);
    return route.fulfill({ status: batches.length === 1 ? 503 : 204 });
  });
  await view.goto(url);
  const first = items.slice(0, 500).map(item => item.id);
  await expect.poll(() => batches).toEqual([first, [501], first]);
});

test('processing errors are reported separately from HTTP failures and polling recovers', async t => {
  const view = await reader(t);
  let requests = 0;
  const errors = [];
  view.on('console', event => {
    if (event.type() === 'error') errors.push(event.text());
  });
  await view.route('**/channels/1/messages?*', route => {
    requests++;
    if (requests === 1) return route.fulfill({ json: { now: 'invalid', items: [] } });
    if (requests === 2) return route.fulfill({ status: 503 });
    return snapshot(route, [message(1, false)], 8000);
  });
  await view.goto(url);
  const notice = view.getByText('Message updates unavailable.', { exact: false });
  await expect.poll(() => errors.some(text => text.includes('Invalid reader snapshot'))).toBe(true);
  await expect(notice).toHaveCount(0);
  await view.clock.fastForward(4100);
  await expect(notice).toBeVisible();
  await view.clock.fastForward(4000);
  await expect(view.locator('article')).toContainText('Entry 1');
  await expect(notice).toHaveCount(0);
});
