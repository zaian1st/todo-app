import { describe, expect, it, vi } from 'vitest';
import type { Task } from '../../src/model';
import { MemoryStorageAdapter } from '../../src/storage';
import { activeCount, completedCount, createTaskStore, visibleTasks } from '../../src/store';

function makeStore(initial: Task[] = []) {
  const adapter = new MemoryStorageAdapter(initial);
  let n = 0;
  const store = createTaskStore(adapter, { now: () => 1000 + n, newId: () => `id${++n}` });
  return { adapter, store };
}

const t = (id: string, text: string, completed = false): Task => ({ id, text, completed, createdAt: 1 });

describe('TaskStore add', () => {
  it('trims, appends to the end, unchecked, and saves immediately', () => {
    const { store, adapter } = makeStore([t('a', 'first')]);
    expect(store.add('  Buy milk  ')).toEqual({ ok: true });
    const tasks = store.getState().tasks;
    expect(tasks.map((x) => x.text)).toEqual(['first', 'Buy milk']);
    expect(tasks[1]).toMatchObject({ completed: false, id: 'id1' });
    expect(adapter.saved).toHaveLength(2);
  });

  it('rejects empty and whitespace-only without saving', () => {
    const { store, adapter } = makeStore();
    expect(store.add('')).toEqual({ ok: false, reason: 'empty' });
    expect(store.add('   \n\t ')).toEqual({ ok: false, reason: 'empty' });
    expect(adapter.saveCalls).toBe(0);
  });

  it('accepts exactly 200 chars and rejects 201', () => {
    const { store } = makeStore();
    expect(store.add('x'.repeat(200))).toEqual({ ok: true });
    expect(store.add('x'.repeat(201))).toEqual({ ok: false, reason: 'too-long' });
    expect(store.getState().tasks).toHaveLength(1);
  });
});

describe('TaskStore toggle / edit / remove / clear', () => {
  it('toggles and reports not-found', () => {
    const { store } = makeStore([t('a', 'one')]);
    store.toggle('a');
    expect(store.getState().tasks[0]?.completed).toBe(true);
    store.toggle('a');
    expect(store.getState().tasks[0]?.completed).toBe(false);
    expect(store.toggle('nope')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('edit trims, saves, keeps position', () => {
    const { store } = makeStore([t('a', 'one'), t('b', 'two')]);
    expect(store.edit('a', '  uno ')).toEqual({ ok: true });
    expect(store.getState().tasks.map((x) => x.text)).toEqual(['uno', 'two']);
  });

  it('edit with empty text removes the task', () => {
    const { store } = makeStore([t('a', 'one'), t('b', 'two')]);
    store.edit('a', '   ');
    expect(store.getState().tasks.map((x) => x.id)).toEqual(['b']);
  });

  it('edit unchanged text does not save; too-long and not-found are rejected', () => {
    const { store, adapter } = makeStore([t('a', 'one')]);
    expect(store.edit('a', ' one ')).toEqual({ ok: true });
    expect(adapter.saveCalls).toBe(0);
    expect(store.edit('a', 'y'.repeat(201))).toEqual({ ok: false, reason: 'too-long' });
    expect(store.edit('zzz', 'x')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('remove deletes one task; clearCompleted removes all completed', () => {
    const { store } = makeStore([t('a', 'one', true), t('b', 'two'), t('c', 'three', true)]);
    store.remove('b');
    expect(store.getState().tasks.map((x) => x.id)).toEqual(['a', 'c']);
    expect(store.remove('b')).toEqual({ ok: false, reason: 'not-found' });
    store.clearCompleted();
    expect(store.getState().tasks).toEqual([]);
  });

  it('does not mutate previous state arrays', () => {
    const { store } = makeStore([t('a', 'one')]);
    const before = store.getState().tasks;
    store.add('two');
    expect(before).toHaveLength(1);
  });
});

describe('selectors and filter', () => {
  it('filters and counts', () => {
    const { store } = makeStore([t('a', 'one', true), t('b', 'two'), t('c', 'three')]);
    const s = () => store.getState();
    expect(activeCount(s())).toBe(2);
    expect(completedCount(s())).toBe(1);
    store.setFilter('active');
    expect(visibleTasks(s()).map((x) => x.id)).toEqual(['b', 'c']);
    store.setFilter('completed');
    expect(visibleTasks(s()).map((x) => x.id)).toEqual(['a']);
    store.setFilter('all');
    expect(visibleTasks(s())).toHaveLength(3);
  });

  it('filter is in-memory only and ignores invalid values', () => {
    const { store, adapter } = makeStore();
    store.setFilter('active');
    expect(adapter.saveCalls).toBe(0);
    store.setFilter('bogus' as never);
    expect(store.getState().filter).toBe('active');
  });
});

describe('subscribe and errors', () => {
  it('notifies after every change and supports unsubscribe', () => {
    const { store } = makeStore();
    const fn = vi.fn();
    const off = store.subscribe(fn);
    store.add('a');
    store.setFilter('active');
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    store.add('b');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('keeps in-memory state and sets storageError when save fails, clears when it recovers', () => {
    const { store, adapter } = makeStore();
    adapter.failSave = 'save-failed';
    store.add('a');
    expect(store.getState().tasks).toHaveLength(1);
    expect(store.getState().storageError).toBe('save-failed');
    adapter.failSave = null;
    store.add('b');
    expect(store.getState().storageError).toBe('none');
  });

  it('surfaces save-too-large, keeps memory state, clears on recovery', () => {
    const { store, adapter } = makeStore();
    adapter.failSave = 'save-too-large';
    store.add('a');
    expect(store.getState().tasks).toHaveLength(1);
    expect(store.getState().storageError).toBe('save-too-large');
    adapter.failSave = null;
    store.add('b');
    expect(store.getState().storageError).toBe('none');
  });

  it('surfaces load errors and lets the user dismiss them', () => {
    const store = createTaskStore(new MemoryStorageAdapter([], 'load-corrupt'));
    expect(store.getState().storageError).toBe('load-corrupt');
    store.dismissError();
    expect(store.getState().storageError).toBe('none');
  });
});

describe('cross-tab changes', () => {
  it('replaces tasks from an external change without saving', () => {
    const { store, adapter } = makeStore([t('a', 'one')]);
    const fn = vi.fn();
    store.subscribe(fn);
    adapter.emitExternal([t('z', 'from other tab')]);
    expect(store.getState().tasks.map((x) => x.id)).toEqual(['z']);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(adapter.saveCalls).toBe(0);
  });

  it('destroy stops listening', () => {
    const { store, adapter } = makeStore();
    store.destroy();
    adapter.emitExternal([t('z', 'x')]);
    expect(store.getState().tasks).toEqual([]);
  });
});
