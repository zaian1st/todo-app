import type { Filter } from './model';
import type { Els, UiState } from './render';
import { visibleTasks, type TaskStore } from './store';

function isFilter(v: string | undefined): v is Filter {
  return v === 'all' || v === 'active' || v === 'completed';
}

/** Event delegation: one listener per container, ids read from data-id. */
export function bindEvents(els: Els, store: TaskStore, ui: UiState, refresh: () => void): void {
  /** Focus key of the item next to `id` in the visible list, else the input. */
  function neighborFocus(id: string): string {
    const vis = visibleTasks(store.getState());
    const i = vis.findIndex((t) => t.id === id);
    const next = vis[i + 1] ?? vis[i - 1];
    return next ? `toggle:${next.id}` : 'new-task';
  }

  function commitEdit(id: string, value: string, refocus: boolean): void {
    ui.editingId = null;
    const fallback = neighborFocus(id);
    const res = store.edit(id, value);
    const stillThere = store.getState().tasks.some((t) => t.id === id);
    if (refocus) ui.pendingFocus = res.ok && stillThere ? `edit:${id}` : fallback;
    refresh();
  }

  function startEdit(id: string): void {
    ui.editingId = id;
    refresh();
  }

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const res = store.add(els.input.value);
    if (res.ok) els.input.value = '';
    else if (res.reason === 'empty') els.input.value = ''; // whitespace-only is discarded
    els.input.focus();
  });

  els.list.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.dataset['action'] !== 'toggle') return;
    const id = t.closest('li')?.dataset['id'];
    if (!id) return;
    if (store.getState().filter !== 'all') ui.pendingFocus = neighborFocus(id); // item leaves the view
    store.toggle(id);
    refresh();
  });

  els.list.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-action]') : null;
    const id = t?.closest('li')?.dataset['id'];
    if (!t || !id) return;
    if (t.dataset['action'] === 'edit') startEdit(id);
    else if (t.dataset['action'] === 'delete') {
      ui.pendingFocus = neighborFocus(id);
      store.remove(id);
      refresh();
    }
  });

  els.list.addEventListener('dblclick', (e) => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-action="label"]') : null;
    const id = t?.closest('li')?.dataset['id'];
    if (id) startEdit(id);
  });

  els.list.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.dataset['action'] !== 'edit-input') return;
    const id = t.closest('li')?.dataset['id'];
    if (!id) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit(id, t.value, true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      ui.editingId = null; // set first so the blur that follows does not save
      ui.pendingFocus = `edit:${id}`;
      refresh();
    }
  });

  els.list.addEventListener('focusout', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.dataset['action'] !== 'edit-input') return;
    const id = t.closest('li')?.dataset['id'];
    if (id && ui.editingId === id) commitEdit(id, t.value, false);
  });

  for (const f of els.filters) {
    f.addEventListener('click', () => {
      const v = f.dataset['filter'];
      if (isFilter(v)) store.setFilter(v);
    });
  }

  els.clearCompleted.addEventListener('click', () => {
    ui.pendingFocus = 'new-task';
    store.clearCompleted();
    refresh();
  });

  els.bannerDismiss.addEventListener('click', () => {
    store.dismissError();
    els.input.focus();
  });
}
