import { expect, type Page } from '@playwright/test';

export const KEY = 'todo-app:v1';
export const BACKUP_PREFIX = 'todo-app:v1:corrupt-';

export const input = (p: Page) => p.locator('#new-task');
export const items = (p: Page) => p.locator('#task-list li[data-id]');
export const count = (p: Page) => p.locator('#count');
export const banner = (p: Page) => p.locator('#banner');

export async function add(p: Page, text: string): Promise<void> {
  await input(p).fill(text);
  await input(p).press('Enter');
}

export async function addMany(p: Page, texts: string[]): Promise<void> {
  for (const t of texts) await add(p, t);
  await expect(items(p)).toHaveCount(texts.length);
}

export const row = (p: Page, text: string) => items(p).filter({ has: p.locator('.label', { hasText: text }) });

/** Set a raw localStorage value, then reload so the app loads it. */
export async function seedRaw(p: Page, raw: string): Promise<void> {
  await p.goto('/');
  await p.evaluate(([k, v]) => localStorage.setItem(k!, v!), [KEY, raw]);
  await p.reload();
}

export const payload = (tasks: unknown[], version: unknown = 1) => JSON.stringify({ version, tasks });

export const task = (id: string, text: string, completed = false, createdAt = 1) => ({ id, text, completed, createdAt });

export const storedTasks = (p: Page) =>
  p.evaluate((k) => {
    const raw = localStorage.getItem(k);
    return raw === null ? null : (JSON.parse(raw) as { version: number; tasks: { text: string; completed: boolean }[] });
  }, KEY);

export const backupKeys = (p: Page) =>
  p.evaluate((pre) => Object.keys(localStorage).filter((k) => k.startsWith(pre)), BACKUP_PREFIX);
