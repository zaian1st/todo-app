// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_PREFIX, MAX_PAYLOAD_CHARS, MAX_TASKS, STORAGE_KEY, parseStoredPayload } from '../../src/model';
import { LocalStorageAdapter } from '../../src/storage';

const good = { id: 'a', text: 'Buy milk', completed: false, createdAt: 1764662400000 };
const doc = (tasks: unknown, version: unknown = 1) => JSON.stringify({ version, tasks });
const backups = () =>
  Object.keys(localStorage).filter((k) => k.startsWith(BACKUP_PREFIX));

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('parseStoredPayload (SR-5, SR-6)', () => {
  it('accepts a valid document', () => {
    expect(parseStoredPayload(doc([good]))).toEqual({ ok: true, tasks: [good] });
  });

  it.each([
    ['invalid JSON', '{nope'],
    ['not an object', '[1,2]'],
    ['null', 'null'],
    ['missing version', JSON.stringify({ tasks: [] })],
    ['version 2', doc([], 2)],
    ['version as string', doc([], '1')],
    ['tasks not an array', JSON.stringify({ version: 1, tasks: {} })],
  ])('treats %s as corrupt', (_n, raw) => {
    expect(parseStoredPayload(raw)).toEqual({ ok: false });
  });

  it('treats more than 5,000 items as corrupt, exactly 5,000 as fine', () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ ...good, id: `i${i}` }));
    expect(parseStoredPayload(doc(mk(5001)))).toEqual({ ok: false });
    const ok = parseStoredPayload(doc(mk(5000)));
    expect(ok.ok && ok.tasks.length).toBe(5000);
  });

  it('treats payloads over 1 MB as corrupt', () => {
    const raw = doc([good]) + ' '.repeat(MAX_PAYLOAD_CHARS);
    expect(parseStoredPayload(raw)).toEqual({ ok: false });
  });

  it('drops invalid items, duplicates, and cuts long text', () => {
    const r = parseStoredPayload(
      doc([
        good,
        { ...good }, // duplicate id
        { ...good, id: 'b', text: '   ' },
        { ...good, id: 'c', text: 5 },
        { ...good, id: 'd', completed: 'yes' },
        { ...good, id: 'e', createdAt: 'x' },
        { ...good, id: 'f', createdAt: null },
        { ...good, id: 'x'.repeat(65) },
        { ...good, id: '' },
        { ...good, id: 'g', text: '  padded  ' },
        { ...good, id: 'h', text: 'y'.repeat(300) },
        null,
        'str',
        [],
      ]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tasks.map((x) => x.id)).toEqual(['a', 'g', 'h']);
    expect(r.tasks[1]?.text).toBe('padded');
    expect(r.tasks[2]?.text).toHaveLength(200);
  });

  it('copies only known fields and never pollutes prototypes', () => {
    const raw =
      '{"version":1,"__proto__":{"polluted":true},"tasks":[{"id":"a","text":"x","completed":false,"createdAt":1,' +
      '"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"extra":"nope"}]}';
    const r = parseStoredPayload(raw);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.tasks[0] ?? {}).sort()).toEqual(['completed', 'createdAt', 'id', 'text']);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('keeps HTML-looking text as literal text', () => {
    const xss = '<img src=x onerror=alert(1)>';
    const r = parseStoredPayload(doc([{ ...good, text: xss }]));
    expect(r.ok && r.tasks[0]?.text).toBe(xss);
  });
});

describe('LocalStorageAdapter.load', () => {
  it('returns empty with no error when the key is missing', () => {
    expect(new LocalStorageAdapter().load()).toEqual({ tasks: [], error: 'none' });
  });

  it('loads saved tasks', () => {
    localStorage.setItem(STORAGE_KEY, doc([good]));
    expect(new LocalStorageAdapter().load()).toEqual({ tasks: [good], error: 'none' });
  });

  it('backs up corrupt data, starts empty, flags load-corrupt', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    const r = new LocalStorageAdapter().load();
    expect(r).toEqual({ tasks: [], error: 'load-corrupt' });
    const keys = backups();
    expect(keys).toHaveLength(1);
    expect(localStorage.getItem(keys[0] as string)).toBe('{broken');
  });

  it('keeps at most one backup (newest wins)', () => {
    localStorage.setItem(`${BACKUP_PREFIX}1`, 'old1');
    localStorage.setItem(`${BACKUP_PREFIX}2`, 'old2');
    localStorage.setItem(STORAGE_KEY, doc([], 2)); // newer version
    new LocalStorageAdapter().load();
    const keys = backups();
    expect(keys).toHaveLength(1);
    expect(localStorage.getItem(keys[0] as string)).toBe(doc([], 2));
  });

  it('does not crash when the backup write fails', () => {
    localStorage.setItem(STORAGE_KEY, 'garbage');
    const adapter = new LocalStorageAdapter();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(adapter.load()).toEqual({ tasks: [], error: 'load-corrupt' });
  });

  it('reports unavailable when getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(new LocalStorageAdapter().load()).toEqual({ tasks: [], error: 'unavailable' });
  });
});

describe('LocalStorageAdapter.save', () => {
  it('refuses more than 5,000 tasks and leaves the stored copy untouched (SR-5)', () => {
    const a = new LocalStorageAdapter();
    a.save([good]);
    const many = Array.from({ length: MAX_TASKS + 1 }, (_, i) => ({ ...good, id: `t${i}` }));
    expect(a.save(many)).toEqual({ ok: false, error: 'save-too-large' });
    expect(parseStoredPayload(localStorage.getItem(STORAGE_KEY) as string)).toEqual({ ok: true, tasks: [good] });
  });

  it('accepts exactly 5,000 tasks and round-trips through load', () => {
    const a = new LocalStorageAdapter();
    const many = Array.from({ length: MAX_TASKS }, (_, i) => ({ ...good, id: `t${i}` }));
    expect(a.save(many)).toEqual({ ok: true, error: 'none' });
    expect(a.load().tasks).toHaveLength(MAX_TASKS);
  });

  it('refuses a payload over 1 MB by serialized size', () => {
    const a = new LocalStorageAdapter();
    const big = Array.from({ length: 4000 }, (_, i) => ({ ...good, id: `t${i}`, text: 'x'.repeat(200) }));
    expect(JSON.stringify({ version: 1, tasks: big }).length).toBeGreaterThan(MAX_PAYLOAD_CHARS);
    expect(a.save(big)).toEqual({ ok: false, error: 'save-too-large' });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('writes the versioned envelope', () => {
    const r = new LocalStorageAdapter().save([good]);
    expect(r).toEqual({ ok: true, error: 'none' });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string)).toEqual({ version: 1, tasks: [good] });
  });

  it('never throws: quota -> save-failed, security -> unavailable', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    spy.mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(new LocalStorageAdapter().save([good])).toEqual({ ok: false, error: 'save-failed' });
    spy.mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(new LocalStorageAdapter().save([good])).toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('LocalStorageAdapter.onExternalChange (SR-6)', () => {
  const fire = (init: StorageEventInit) =>
    window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage, ...init }));

  it('passes validated tasks from another tab', () => {
    const cb = vi.fn();
    const off = new LocalStorageAdapter().onExternalChange(cb);
    fire({ key: STORAGE_KEY, newValue: doc([good, { id: 'bad' }]) });
    expect(cb).toHaveBeenCalledWith([good]);
    off();
    fire({ key: STORAGE_KEY, newValue: doc([good]) });
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('ignores malicious or corrupt payloads and unrelated keys', () => {
    const cb = vi.fn();
    new LocalStorageAdapter().onExternalChange(cb);
    fire({ key: STORAGE_KEY, newValue: '{bad' });
    fire({ key: STORAGE_KEY, newValue: doc([], 99) });
    fire({ key: 'other', newValue: doc([good]) });
    expect(cb).not.toHaveBeenCalled();
  });

  it('treats removal and clear() as an empty list', () => {
    const cb = vi.fn();
    new LocalStorageAdapter().onExternalChange(cb);
    fire({ key: STORAGE_KEY, newValue: null });
    fire({ key: null });
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenLastCalledWith([]);
  });
});
