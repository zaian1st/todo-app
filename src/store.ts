import { MAX_TEXT, type Filter, type StorageError, type Task } from './model';
import type { StorageAdapter, Unsubscribe } from './storage';

export interface StoreState {
  tasks: readonly Task[];
  filter: Filter;
  storageError: StorageError;
}

export type ActionResult = { ok: true } | { ok: false; reason: 'empty' | 'too-long' | 'not-found' };

export interface StoreDeps {
  now(): number;
  newId(): string;
}

export interface TaskStore {
  getState(): Readonly<StoreState>;
  subscribe(listener: (s: StoreState) => void): Unsubscribe;
  add(text: string): ActionResult;
  toggle(id: string): ActionResult;
  edit(id: string, text: string): ActionResult;
  remove(id: string): ActionResult;
  clearCompleted(): ActionResult;
  setFilter(f: Filter): void;
  dismissError(): void;
  destroy(): void;
}

function defaultId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); // non-secure-context fallback
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function createTaskStore(adapter: StorageAdapter, deps?: Partial<StoreDeps>): TaskStore {
  const now = deps?.now ?? (() => Date.now());
  const newId = deps?.newId ?? defaultId;

  const loaded = adapter.load();
  let state: StoreState = { tasks: loaded.tasks, filter: 'all', storageError: loaded.error };
  const listeners = new Set<(s: StoreState) => void>();

  function notify(): void {
    for (const l of [...listeners]) l(state);
  }

  function commit(tasks: readonly Task[]): void {
    const res = adapter.save(tasks);
    let storageError = state.storageError;
    if (!res.ok) storageError = res.error === 'none' ? 'save-failed' : res.error;
    else if (storageError === 'save-failed' || storageError === 'save-too-large' || storageError === 'unavailable') storageError = 'none';
    state = { ...state, tasks, storageError };
    notify();
  }

  const unsubExternal = adapter.onExternalChange((tasks) => {
    state = { ...state, tasks: [...tasks] };
    notify();
  });

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    add(text) {
      const t = text.trim();
      if (t.length === 0) return { ok: false, reason: 'empty' };
      if (t.length > MAX_TEXT) return { ok: false, reason: 'too-long' };
      commit([...state.tasks, { id: newId(), text: t, completed: false, createdAt: now() }]);
      return { ok: true };
    },
    toggle(id) {
      if (!state.tasks.some((t) => t.id === id)) return { ok: false, reason: 'not-found' };
      commit(state.tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
      return { ok: true };
    },
    edit(id, text) {
      const existing = state.tasks.find((t) => t.id === id);
      if (!existing) return { ok: false, reason: 'not-found' };
      const t = text.trim();
      if (t.length === 0) {
        commit(state.tasks.filter((x) => x.id !== id));
        return { ok: true };
      }
      if (t.length > MAX_TEXT) return { ok: false, reason: 'too-long' };
      if (t === existing.text) return { ok: true };
      commit(state.tasks.map((x) => (x.id === id ? { ...x, text: t } : x)));
      return { ok: true };
    },
    remove(id) {
      if (!state.tasks.some((t) => t.id === id)) return { ok: false, reason: 'not-found' };
      commit(state.tasks.filter((t) => t.id !== id));
      return { ok: true };
    },
    clearCompleted() {
      commit(state.tasks.filter((t) => !t.completed));
      return { ok: true };
    },
    setFilter(f) {
      if (f !== 'all' && f !== 'active' && f !== 'completed') return;
      state = { ...state, filter: f };
      notify();
    },
    dismissError() {
      if (state.storageError === 'none') return;
      state = { ...state, storageError: 'none' };
      notify();
    },
    destroy() {
      unsubExternal();
      listeners.clear();
    },
  };
}

export function visibleTasks(s: StoreState): Task[] {
  if (s.filter === 'active') return s.tasks.filter((t) => !t.completed);
  if (s.filter === 'completed') return s.tasks.filter((t) => t.completed);
  return [...s.tasks];
}
export const activeCount = (s: StoreState): number => s.tasks.filter((t) => !t.completed).length;
export const completedCount = (s: StoreState): number => s.tasks.filter((t) => t.completed).length;
