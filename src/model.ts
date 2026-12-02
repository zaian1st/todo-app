export type Filter = 'all' | 'active' | 'completed';
export type StorageError = 'none' | 'load-corrupt' | 'save-failed' | 'save-too-large' | 'unavailable';

export interface Task {
  id: string;
  text: string;
  completed: boolean;
  createdAt: number;
}

export const STORAGE_KEY = 'todo-app:v1';
export const BACKUP_PREFIX = 'todo-app:v1:corrupt-';
export const SCHEMA_VERSION = 1;
export const MAX_TEXT = 200;
export const MAX_ID = 64;
export const MAX_TASKS = 5000; // SR-5
export const MAX_PAYLOAD_CHARS = 1_048_576; // SR-5: 1 MB

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Trim and cut to MAX_TEXT. Returns null when nothing is left. */
export function normalizeText(input: string): string | null {
  let t = input.trim();
  if (t.length > MAX_TEXT) t = t.slice(0, MAX_TEXT).trim();
  return t.length > 0 ? t : null;
}

/** SR-6: allowlist copy. Builds a fresh Task from validated fields only. */
export function toTask(raw: unknown): Task | null {
  if (!isRecord(raw)) return null;
  const { id, text, completed, createdAt } = raw;
  if (typeof id !== 'string' || id.length < 1 || id.length > MAX_ID) return null;
  if (typeof text !== 'string') return null;
  const clean = normalizeText(text);
  if (clean === null) return null;
  if (typeof completed !== 'boolean') return null;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  return { id, text: clean, completed, createdAt };
}

export type ParseResult = { ok: true; tasks: Task[] } | { ok: false };

/**
 * The single validation path (SR-5/SR-6): used by load(), the `storage` event
 * and any future import. Never throws.
 */
export function parseStoredPayload(raw: string): ParseResult {
  if (raw.length > MAX_PAYLOAD_CHARS) return { ok: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (!isRecord(parsed)) return { ok: false };
  if (parsed['version'] !== SCHEMA_VERSION) return { ok: false }; // newer or unknown: treat as corrupt
  const list = parsed['tasks'];
  if (!Array.isArray(list) || list.length > MAX_TASKS) return { ok: false };
  const seen = new Set<string>();
  const tasks: Task[] = [];
  for (const item of list) {
    const task = toTask(item);
    if (task === null || seen.has(task.id)) continue;
    seen.add(task.id);
    tasks.push(task);
  }
  return { ok: true, tasks };
}
