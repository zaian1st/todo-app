import { expect, test } from '@playwright/test';
import { add, addMany, count, input, items, row, storedTasks } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('US-1 add a task', () => {
  test('Enter adds task at bottom, unchecked; input clears and keeps focus', async ({ page }) => {
    await addMany(page, ['first', 'second']);
    await expect(items(page).nth(1).locator('.label')).toHaveText('second');
    await expect(items(page).nth(1).locator('.toggle')).not.toBeChecked();
    await expect(input(page)).toHaveValue('');
    await expect(input(page)).toBeFocused();
  });

  test('Add button works', async ({ page }) => {
    await input(page).fill('via button');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(items(page)).toHaveCount(1);
    await expect(input(page)).toBeFocused();
  });

  test('empty and whitespace-only input is not added', async ({ page }) => {
    await input(page).press('Enter');
    await add(page, '    ');
    await expect(items(page)).toHaveCount(0);
  });

  test('text is trimmed', async ({ page }) => {
    await add(page, '   padded   ');
    await expect(items(page).first().locator('.label')).toHaveText('padded');
    expect((await storedTasks(page))?.tasks[0]?.text).toBe('padded');
  });

  test('input stops at 200 characters', async ({ page }) => {
    await input(page).click();
    await page.keyboard.insertText('x'.repeat(250));
    await expect(input(page)).toHaveValue('x'.repeat(200));
    await page.keyboard.insertText('y');
    await expect(input(page)).toHaveValue('x'.repeat(200));
  });
});

test.describe('US-2 complete / un-complete', () => {
  test('toggle updates style and counter', async ({ page }) => {
    await addMany(page, ['a', 'b']);
    await expect(count(page)).toHaveText('2 items left');
    await row(page, 'a').locator('.toggle').check();
    await expect(row(page, 'a')).toHaveClass(/completed/);
    await expect(row(page, 'a').locator('.label')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(count(page)).toHaveText('1 item left');
    await row(page, 'a').locator('.toggle').uncheck();
    await expect(row(page, 'a')).not.toHaveClass(/completed/);
    await expect(count(page)).toHaveText('2 items left');
  });
});

test.describe('US-3 edit a task', () => {
  test('double-click edits with text selected; Enter saves', async ({ page }) => {
    await add(page, 'old text');
    await row(page, 'old text').locator('.label').dblclick();
    const edit = page.locator('.edit-input');
    await expect(edit).toBeFocused();
    const selected = await edit.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0));
    expect(selected).toBe('old text');
    await edit.fill('new text');
    await edit.press('Enter');
    await expect(row(page, 'new text')).toHaveCount(1);
    expect((await storedTasks(page))?.tasks[0]?.text).toBe('new text');
  });

  test('Edit button enters edit mode; blur saves', async ({ page }) => {
    await add(page, 'blur me');
    await page.getByRole('button', { name: 'Edit blur me' }).click();
    await page.locator('.edit-input').fill('blurred');
    await input(page).click(); // blur
    await expect(row(page, 'blurred')).toHaveCount(1);
  });

  test('Escape cancels and restores old text', async ({ page }) => {
    await add(page, 'keep me');
    await page.getByRole('button', { name: 'Edit keep me' }).click();
    await page.locator('.edit-input').fill('discarded');
    await page.locator('.edit-input').press('Escape');
    await expect(row(page, 'keep me')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Edit keep me' })).toBeFocused();
  });

  test('saving empty text deletes the task', async ({ page }) => {
    await addMany(page, ['one', 'two']);
    await page.getByRole('button', { name: 'Edit one' }).click();
    await page.locator('.edit-input').fill('   ');
    await page.locator('.edit-input').press('Enter');
    await expect(items(page)).toHaveCount(1);
    await expect(row(page, 'two')).toHaveCount(1);
  });
});

test.describe('US-4 delete a task', () => {
  test('Delete removes immediately with no dialog', async ({ page }) => {
    let dialogs = 0;
    page.on('dialog', (d) => {
      dialogs++;
      void d.dismiss();
    });
    await addMany(page, ['a', 'b', 'c']);
    await page.getByRole('button', { name: 'Delete b' }).click();
    await expect(items(page)).toHaveCount(2);
    await expect(row(page, 'b')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});

test.describe('US-5 persistence', () => {
  test('tasks, order and states survive reload', async ({ page }) => {
    await addMany(page, ['one', 'two', 'three']);
    await row(page, 'two').locator('.toggle').check();
    await page.reload();
    await expect(items(page).locator('.label')).toHaveText(['one', 'two', 'three']);
    await expect(row(page, 'two').locator('.toggle')).toBeChecked();
    await expect(row(page, 'one').locator('.toggle')).not.toBeChecked();
    await expect(count(page)).toHaveText('2 items left');
  });

  test('edit and delete are saved at once', async ({ page }) => {
    await addMany(page, ['x', 'y']);
    await page.getByRole('button', { name: 'Delete x' }).click();
    expect((await storedTasks(page))?.tasks.map((t) => t.text)).toEqual(['y']);
  });
});

test.describe('US-6 filter and clear', () => {
  test.beforeEach(async ({ page }) => {
    await addMany(page, ['a', 'b', 'c']);
    await row(page, 'b').locator('.toggle').check();
  });

  test('filters show correct subsets and highlight selection', async ({ page }) => {
    const f = (n: string) => page.locator(`button.filter[data-filter=${n}]`);
    await expect(f('all')).toHaveAttribute('aria-pressed', 'true');
    await f('active').click();
    await expect(f('active')).toHaveAttribute('aria-pressed', 'true');
    await expect(items(page).locator('.label')).toHaveText(['a', 'c']);
    await f('completed').click();
    await expect(items(page).locator('.label')).toHaveText(['b']);
    await f('all').click();
    await expect(items(page)).toHaveCount(3);
  });

  test('Clear completed removes completed and hides itself', async ({ page }) => {
    const clear = page.locator('#clear-completed');
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(items(page).locator('.label')).toHaveText(['a', 'c']);
    await expect(clear).toBeHidden();
  });

  test('Clear completed is hidden when none completed', async ({ page }) => {
    await row(page, 'b').locator('.toggle').uncheck();
    await expect(page.locator('#clear-completed')).toBeHidden();
  });
});

test('counter uses singular for 1 item', async ({ page }) => {
  await add(page, 'solo');
  await expect(count(page)).toHaveText('1 item left');
});
