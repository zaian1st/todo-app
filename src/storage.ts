import {
  MAX_PAYLOAD_CHARS,
  MAX_TASKS,
  BACKUP_PREFIX,
  SCHEMA_VERSION,
  STORAGE_KEY,
  parseStoredPayload,
  type StorageError,
  type Task,
} from './model';

export type Unsubscribe = () => void;
export interface LoadResult {
  tasks: Task[];
  error: StorageError;
}
export interface SaveResult {
  ok: boolean;
  error: StorageError;
}

export interface StorageAdapter {
  load(): LoadResult;
  save(tasks: readonly Task[]): SaveResult;
  onExternalChange(cb: (tasks: Task[]) => void): Unsubscribe;
}

export interface LocalStorageAdapterOptions {
  storage?: Storage;
  target?: EventTarget;
}

export class LocalStorageAdapter implements StorageAdapter {
  private readonly injected: Storage | undefined;
  private readonly target: EventTarget;

  constructor(opts: LocalStorageAdapterOptions = {}) {
    this.injected = opts.storage;
    this.target = opts.target ?? window;
  }

  /** Accessing window.localStorage can itself throw (blocked cookies). */
  private area(): Storage | null {
    try {
      return this.injected ?? window.localStorage;
    } catch {
      return null;
    }
  }

  load(): LoadResult {
    const area = this.area();
    if (!area) return { tasks: [], error: 'unavailable' };
    let raw: string | null;
    try {
      raw = area.getItem(STORAGE_KEY);
    } catch {
      return { tasks: [], error: 'unavailable' };
    }
    if (raw === null) return { tasks: [], error: 'none' };
    const result = parseStoredPayload(raw);
    if (result.ok) return { tasks: result.tasks, error: 'none' };
    this.backupCorrupt(area, raw);
    return { tasks: [], error: 'load-corrupt' };
  }

  save(tasks: readonly Task[]): SaveResult {
    const area = this.area();
    if (!area) return { ok: false, error: 'unavailable' };
    // SR-5: same limits as load(); refuse rather than write a payload load() would reset.
    if (tasks.length > MAX_TASKS) return { ok: false, error: 'save-too-large' };
    try {
      const json = JSON.stringify({ version: SCHEMA_VERSION, tasks });
      if (json.length > MAX_PAYLOAD_CHARS) return { ok: false, error: 'save-too-large' };
      area.setItem(STORAGE_KEY, json);
      return { ok: true, error: 'none' };
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      return { ok: false, error: name === 'SecurityError' ? 'unavailable' : 'save-failed' };
    }
  }

  onExternalChange(cb: (tasks: Task[]) => void): Unsubscribe {
    const handler = (ev: Event): void => {
      const e = ev as StorageEvent;
      const area = this.area();
      if (!area || (e.storageArea && e.storageArea !== area)) return;
      if (e.key === null) {
        cb([]); // storage.clear()
        return;
      }
      if (e.key !== STORAGE_KEY) return;
      if (e.newValue === null) {
        cb([]);
        return;
      }
      const result = parseStoredPayload(e.newValue); // SR-6: same validator as load()
      if (result.ok) cb(result.tasks); // invalid payloads are ignored; current state stays
    };
    this.target.addEventListener('storage', handler);
    return () => this.target.removeEventListener('storage', handler);
  }

  /** SR-7: one backup per incident, older ones removed, failures never throw. */
  private backupCorrupt(area: Storage, raw: string): void {
    try {
      const stale: string[] = [];
      for (let i = 0; i < area.length; i++) {
        const k = area.key(i);
        if (k !== null && k.startsWith(BACKUP_PREFIX)) stale.push(k);
      }
      for (const k of stale) area.removeItem(k);
      area.setItem(`${BACKUP_PREFIX}${Date.now()}`, raw);
    } catch {
      // quota or blocked: ignore, load must not crash
    }
  }
}

/** In-memory adapter for unit tests. */
export class MemoryStorageAdapter implements StorageAdapter {
  saved: Task[] | null = null;
  saveCalls = 0;
  failSave: StorageError | null = null;
  private listeners = new Set<(tasks: Task[]) => void>();

  constructor(
    private initial: Task[] = [],
    private loadError: StorageError = 'none',
  ) {}

  load(): LoadResult {
    return { tasks: [...this.initial], error: this.loadError };
  }

  save(tasks: readonly Task[]): SaveResult {
    this.saveCalls++;
    if (this.failSave) return { ok: false, error: this.failSave };
    this.saved = [...tasks];
    return { ok: true, error: 'none' };
  }

  onExternalChange(cb: (tasks: Task[]) => void): Unsubscribe {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emitExternal(tasks: Task[]): void {
    for (const l of [...this.listeners]) l(tasks);
  }
}
