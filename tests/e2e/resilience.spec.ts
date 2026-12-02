import { expect, test } from '@playwright/test';
import { KEY, add, backupKeys, banner, items, payload, seedRaw, storedTasks, task } from './helpers';

test.describe('US-5 / C-3 corrupt or malicious storage', () => {
  const corrupt: [string, string][] = [
    ['invalid JSON', '{not json'],
    ['wrong shape (array)', '[1,2,3]'],
    ['tasks not an array', JSON.stringify({ version: 1, tasks: 'x' })],
    ['future version 2', payload([task('a', 'hi')], 2)],
    ['version as string', payload([task('a', 'hi')], '1')],
    ['10,000 items', payload(Array.from({ length: 10_000 }, (_, i) => task(`id${i}`, 't', false, i)))],
    ['payload over 1 MB', payload([task('a', 'x'.repeat(1_100_000))])],
  ];

  for (const [name, raw] of corrupt) {
    test(`recovers from ${name}: empty list, banner, one backup, still usable`, async ({ page }) => {
      await seedRaw(page, raw);
      await expect(items(page)).toHaveCount(0);
      await expect(banner(page)).toBeVisible();
      expect((await backupKeys(page)).length).toBe(1);
      await add(page, 'works after recovery');
      await expect(items(page)).toHaveCount(1);
      await page.reload();
      await expect(items(page)).toHaveCount(1);
    });
  }

  test('missing key: empty list, no banner', async ({ page }) => {
    await page.goto('/');
    await expect(banner(page)).toBeHidden();
    await expect(items(page)).toHaveCount(0);
  });

  test('at most one backup across repeated incidents', async ({ page }) => {
    await seedRaw(page, '{bad1');
    await page.waitForTimeout(5);
    await page.evaluate((k) => localStorage.setItem(k, '{bad2'), KEY);
    await page.reload();
    const keys = await backupKeys(page);
    expect(keys.length).toBe(1);
    expect(await page.evaluate((k) => localStorage.getItem(k), keys[0]!)).toBe('{bad2');
  });

  test('banner can be dismissed', async ({ page }) => {
    await seedRaw(page, '{bad');
    await page.locator('#banner-dismiss').click();
    await expect(banner(page)).toBeHidden();
  });

  test('prototype-pollution keys do not pollute and bad items are dropped', async ({ page }) => {
    const raw =
      '{"version":1,"__proto__":{"polluted":true},"tasks":[' +
      '{"id":"a","text":"good","completed":false,"createdAt":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}},' +
      '{"id":5,"text":"bad id","completed":false,"createdAt":1},' +
      '{"id":"b","text":"","completed":false,"createdAt":1},' +
      '{"id":"c","text":"bad completed","completed":"yes","createdAt":1}]}';
    await seedRaw(page, raw);
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).first().locator('.label')).toHaveText('good');
    expect(await page.evaluate(() => (Object.prototype as Record<string, unknown>)['polluted'])).toBeUndefined();
    expect(await page.evaluate(() => ({}) as Record<string, unknown>).then((o) => o['polluted'])).toBeUndefined();
  });

  test('over-long stored text is cut to 200 chars', async ({ page }) => {
    await seedRaw(page, payload([task('a', 'z'.repeat(500))]));
    await expect(items(page).first().locator('.label')).toHaveText('z'.repeat(200));
  });
});

test.describe('C-9 storage failure', () => {
  test('setItem throwing QuotaExceededError: banner, app keeps working in memory', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await page.goto('/');
    await add(page, 'in memory');
    await expect(items(page)).toHaveCount(1);
    await expect(banner(page)).toBeVisible();
    await add(page, 'still works');
    await expect(items(page)).toHaveCount(2);
  });

  test('localStorage access throwing SecurityError: app loads, banner, works', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    });
    await page.goto('/');
    await expect(banner(page)).toBeVisible();
    await add(page, 'ephemeral');
    await expect(items(page)).toHaveCount(1);
  });
});

test.describe('C-4 cross-tab sync', () => {
  test('change in tab 2 appears in tab 1', async ({ context }) => {
    const p1 = await context.newPage();
    await p1.goto('/');
    const p2 = await context.newPage();
    await p2.goto('/');
    await add(p2, 'from tab two');
    await expect(items(p1)).toHaveCount(1);
    await expect(items(p1).first().locator('.label')).toHaveText('from tab two');
  });

  test('malicious payloads from tab 2 are ignored by tab 1', async ({ context }) => {
    const p1 = await context.newPage();
    await p1.goto('/');
    await add(p1, 'safe task');
    const p2 = await context.newPage();
    await p2.goto('/');
    await p2.evaluate((k) => localStorage.setItem(k, '{"version":1,"tasks":[{"id":1}'), KEY);
    await p2.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 9, tasks: [] })), KEY);
    await p2.waitForTimeout(300);
    await expect(items(p1)).toHaveCount(1);
    await expect(items(p1).first().locator('.label')).toHaveText('safe task');
    await add(p1, 'still functional');
    await expect(items(p1)).toHaveCount(2);
    expect((await storedTasks(p1))?.tasks.length).toBe(2);
    expect((await backupKeys(p1)).length).toBe(0);
  });

  test('clearing storage in tab 2 empties tab 1', async ({ context }) => {
    const p1 = await context.newPage();
    await p1.goto('/');
    await add(p1, 'will vanish');
    const p2 = await context.newPage();
    await p2.goto('/');
    await p2.evaluate(() => localStorage.clear());
    await expect(items(p1)).toHaveCount(0);
  });
});
