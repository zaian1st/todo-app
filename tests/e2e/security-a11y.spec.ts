import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { add, addMany, count, input, items, row } from './helpers';

const PAYLOADS = [
  '<img src=x onerror=alert(1)>',
  '<script>alert(1)</script>',
  '"><svg onload=alert(1)>',
  ['javascript', 'alert(1)'].join(':'), // built at runtime: lint bans script-URL literals
];

/** Collect dialogs, page errors and CSP violations on the page. */
function watch(page: Page) {
  const bad: string[] = [];
  page.on('dialog', (d) => {
    bad.push(`dialog:${d.message()}`);
    void d.dismiss();
  });
  page.on('pageerror', (e) => bad.push(`pageerror:${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || /content security policy|trusted type/i.test(m.text())) bad.push(`console:${m.text()}`);
  });
  return bad;
}

test.describe('C-2 XSS payloads render as literal text', () => {
  for (const p of PAYLOADS) {
    test(`payload ${p}`, async ({ page }) => {
      const bad = watch(page);
      await page.goto('/');
      await add(page, p);
      await expect(items(page).first().locator('.label')).toHaveText(p);
      await expect(page.locator('#task-list img, #task-list script, #task-list svg')).toHaveCount(0);
      await expect(items(page).first().locator('.toggle')).toHaveAttribute('aria-label', p);
      await expect(page.getByRole('button', { name: `Delete ${p}` })).toBeVisible();

      // via edit as well
      await add(page, 'plain');
      await page.getByRole('button', { name: 'Edit plain' }).click();
      await page.locator('.edit-input').fill(p + ' edited');
      await page.locator('.edit-input').press('Enter');
      await expect(row(page, 'edited').locator('.label')).toHaveText(p + ' edited');

      await page.reload();
      await expect(items(page).first().locator('.label')).toHaveText(p);
      await page.waitForTimeout(200);
      expect(bad).toEqual([]);
    });
  }
});

test.describe('C-5 / C-8 production build: CSP and no runtime network', () => {
  test('CSP meta is the exact SR-3 policy', async ({ page, request }) => {
    const html = await (await request.get('/')).text();
    const m = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(html);
    expect(m?.[1]?.replaceAll('&#39;', "'")).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'",
    );
    expect(html).not.toMatch(/unsafe-(inline|eval)/);
    await page.goto('/');
  });

  test('full US-1..US-6 flow makes only same-origin static requests and no console errors', async ({ page, baseURL }) => {
    const bad = watch(page);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const afterLoad = requests.length;
    await addMany(page, ['a', 'b', 'c']);
    await row(page, 'a').locator('.toggle').check();
    await page.getByRole('button', { name: 'Edit b' }).click();
    await page.locator('.edit-input').fill('b2');
    await page.locator('.edit-input').press('Enter');
    await page.locator('button.filter[data-filter=completed]').click();
    await page.locator('button.filter[data-filter=all]').click();
    await page.locator('#clear-completed').click();
    await page.getByRole('button', { name: 'Delete c' }).click();
    await page.reload();
    await page.waitForLoadState('networkidle');
    expect(requests.slice(afterLoad).filter((u) => !u.startsWith(baseURL!))).toEqual([]);
    expect(requests.filter((u) => !u.startsWith(baseURL!))).toEqual([]);
    expect(bad).toEqual([]);
  });
});

test.describe('US-7 keyboard only', () => {
  test('every action works by keyboard', async ({ page }) => {
    await page.goto('/');
    await expect(input(page)).toBeVisible();
    await input(page).focus();

    // Add via Enter
    await page.keyboard.type('keyboard task');
    await page.keyboard.press('Enter');
    await page.keyboard.type('second task');
    await page.keyboard.press('Enter');
    await expect(items(page)).toHaveCount(2);

    // Add via Tab to the Add button + Space
    await page.keyboard.type('third');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(items(page)).toHaveCount(3);

    // Tab into first item: checkbox, Space toggles
    const first = items(page).first();
    await first.locator('.toggle').focus();
    await page.keyboard.press('Space');
    await expect(first.locator('.toggle')).toBeChecked();
    await expect(count(page)).toHaveText('2 items left');

    // Tab to Edit button, Enter to edit, type, Enter saves
    await page.keyboard.press('Tab');
    await expect(first.getByRole('button', { name: /^Edit / })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.edit-input')).toBeFocused();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('edited by keyboard');
    await page.keyboard.press('Enter');
    await expect(row(page, 'edited by keyboard')).toHaveCount(1);

    // Escape cancels an edit
    await page.getByRole('button', { name: 'Edit edited by keyboard' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('nope');
    await page.keyboard.press('Escape');
    await expect(row(page, 'edited by keyboard')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Edit edited by keyboard' })).toBeFocused();

    // Filter via keyboard
    await page.locator('button.filter[data-filter=active]').focus();
    await page.keyboard.press('Enter');
    await expect(items(page)).toHaveCount(2);
    await page.locator('button.filter[data-filter=all]').focus();
    await page.keyboard.press('Space');
    await expect(items(page)).toHaveCount(3);

    // Clear completed
    await page.locator('#clear-completed').focus();
    await page.keyboard.press('Enter');
    await expect(items(page)).toHaveCount(2);

    // Delete via keyboard; focus moves to a neighbour or input, not lost
    await page.getByRole('button', { name: 'Delete second task' }).focus();
    await page.keyboard.press('Enter');
    await expect(items(page)).toHaveCount(1);
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
    expect(focusedTag).not.toBe('BODY');
  });

  test('focus indicator is visible on the input', async ({ page }) => {
    await page.goto('/');
    await expect(input(page)).toBeFocused(); // app focuses the input on load
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(input(page)).toBeFocused();
    const outline = await input(page).evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: s.outlineWidth, shadow: s.boxShadow };
    });
    expect(outline.style !== 'none' || outline.shadow !== 'none').toBe(true);
  });
});

test.describe('US-7 mobile 360px', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  test('no horizontal scroll, controls usable with long text', async ({ page }) => {
    await page.goto('/');
    await add(page, 'a'.repeat(200));
    await add(page, 'short one');
    await row(page, 'short one').locator('.toggle').check();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const sel of ['#new-task', 'button[type=submit]', '#task-list li button', '.toggle', 'button.filter']) {
      const box = await page.locator(sel).first().boundingBox();
      expect(box, sel).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    }
    await page.getByRole('button', { name: 'Delete short one' }).tap();
    await expect(items(page)).toHaveCount(1);
  });
});

test.describe('US-7 accessibility (axe, WCAG 2 A/AA)', () => {
  const run = (page: Page) => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();

  test('empty state', async ({ page }) => {
    await page.goto('/');
    expect((await run(page)).violations).toEqual([]);
  });

  test('populated: active, completed, filtered, edit mode, banner', async ({ page }) => {
    await page.goto('/');
    await addMany(page, ['one', 'two', 'three']);
    await row(page, 'two').locator('.toggle').check();
    expect((await run(page)).violations).toEqual([]);
    await page.locator('button.filter[data-filter=completed]').click();
    expect((await run(page)).violations).toEqual([]);
    await page.locator('button.filter[data-filter=all]').click();
    await page.getByRole('button', { name: 'Edit one' }).click();
    expect((await run(page)).violations).toEqual([]);
    await page.locator('.edit-input').press('Escape');
    await page.evaluate(() => localStorage.setItem('todo-app:v1', '{bad'));
    await page.reload();
    await expect(page.locator('#banner')).toBeVisible();
    expect((await run(page)).violations).toEqual([]);
  });

  test('mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    await addMany(page, ['one', 'two']);
    expect((await run(page)).violations).toEqual([]);
  });

  test('document has lang, title, one h1, labelled controls', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle(/.+/);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByLabel('New task')).toBeVisible();
    await expect(page.locator('#banner')).toHaveAttribute('role', 'alert');
  });
});
