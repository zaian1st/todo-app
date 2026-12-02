// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { bindEvents } from '../../src/events';
import { getElements, render, type UiState } from '../../src/render';
import { MemoryStorageAdapter } from '../../src/storage';
import { createTaskStore } from '../../src/store';

const SHELL = `
<div id="banner" hidden><span id="banner-text"></span><button id="banner-dismiss" data-focus="banner-dismiss"></button></div>
<form id="add-form"><input id="new-task" data-focus="new-task"><button type="submit"></button></form>
<ul id="task-list"></ul><p id="empty" hidden></p>
<div id="toolbar" hidden><span id="count"></span>
<button class="filter" data-filter="all"></button><button class="filter" data-filter="active"></button><button class="filter" data-filter="completed"></button>
<button id="clear-completed" hidden></button></div>`;

function setup() {
  // eslint-disable-next-line no-restricted-properties -- static test fixture, never user data
  document.body.innerHTML = SHELL;
  const els = getElements();
  const store = createTaskStore(new MemoryStorageAdapter());
  const ui: UiState = { editingId: null, pendingFocus: null };
  const refresh = () => render(store.getState(), ui, els);
  store.subscribe(refresh);
  bindEvents(els, store, ui, refresh);
  refresh();
  return { els, store, ui };
}

const PAYLOADS = [
  '<img src=x onerror=alert(1)>',
  '<script>alert(1)</script>',
  '"><svg onload=alert(1)>',
  // eslint-disable-next-line no-script-url -- XSS test payload
  'javascript:alert(1)',
];

describe('render (text only)', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it.each(PAYLOADS)('renders %s as literal text, creates no elements', (payload) => {
    const { els, store } = setup();
    store.add(payload);
    const li = els.list.querySelector('li');
    expect(li?.querySelector('.label')?.textContent).toBe(payload);
    expect(els.list.querySelectorAll('img, script, svg, a').length).toBe(0);
    expect(li?.querySelector('.toggle')?.getAttribute('aria-label')).toBe(payload);
    expect(li?.querySelectorAll('*').length).toBe(4); // checkbox, label, edit, delete
  });

  it('shows items-left with singular/plural and hides clear-completed when none', () => {
    const { els, store } = setup();
    expect(els.toolbar.hidden).toBe(true);
    store.add('a');
    expect(els.count.textContent).toBe('1 item left');
    store.add('b');
    expect(els.count.textContent).toBe('2 items left');
    expect(els.clearCompleted.hidden).toBe(true);
    const id = store.getState().tasks[0]?.id as string;
    store.toggle(id);
    expect(els.clearCompleted.hidden).toBe(false);
    expect(els.count.textContent).toBe('1 item left');
  });

  it('marks the selected filter with aria-pressed', () => {
    const { els, store } = setup();
    store.add('a');
    store.setFilter('completed');
    const pressed = els.filters.filter((f) => f.getAttribute('aria-pressed') === 'true');
    expect(pressed.map((f) => f.dataset['filter'])).toEqual(['completed']);
  });

  it('shows the warning banner on save failure', () => {
    const { els, store } = setup();
    expect(els.banner.hidden).toBe(true);
    const adapter = new MemoryStorageAdapter([], 'unavailable');
    const s2 = createTaskStore(adapter);
    render(s2.getState(), { editingId: null, pendingFocus: null }, els);
    expect(els.banner.hidden).toBe(false);
    expect(els.bannerText.textContent).toMatch(/unavailable/i);
    store.destroy();
  });

  it('edit mode: Enter saves, Escape cancels', () => {
    const { els, store } = setup();
    store.add('old');
    const edit = () => els.list.querySelector<HTMLButtonElement>('button[data-action="edit"]');
    edit()?.click();
    let input = els.list.querySelector<HTMLInputElement>('input.edit-input');
    expect(input?.value).toBe('old');
    if (input) input.value = 'changed';
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(store.getState().tasks[0]?.text).toBe('old');
    expect(els.list.querySelector('input.edit-input')).toBeNull();

    edit()?.click();
    input = els.list.querySelector<HTMLInputElement>('input.edit-input');
    if (input) input.value = ' new text ';
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(store.getState().tasks[0]?.text).toBe('new text');
  });

  it('add via form clears input; Delete removes without confirm', () => {
    const { els, store } = setup();
    els.input.value = '  hello ';
    els.form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    expect(store.getState().tasks.map((t) => t.text)).toEqual(['hello']);
    expect(els.input.value).toBe('');
    els.list.querySelector<HTMLButtonElement>('button[data-action="delete"]')?.click();
    expect(store.getState().tasks).toEqual([]);
  });
});
