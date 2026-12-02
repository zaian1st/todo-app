import type { StorageError } from './model';
import { activeCount, completedCount, visibleTasks, type StoreState } from './store';

/** UI-only state, owned by the UI layer (not persisted). */
export interface UiState {
  editingId: string | null;
  /** `data-focus` key to focus after the next render. */
  pendingFocus: string | null;
}

export interface Els {
  banner: HTMLElement;
  bannerText: HTMLElement;
  list: HTMLUListElement;
  empty: HTMLElement;
  toolbar: HTMLElement;
  count: HTMLElement;
  filters: HTMLButtonElement[];
  clearCompleted: HTMLButtonElement;
  input: HTMLInputElement;
  form: HTMLFormElement;
  bannerDismiss: HTMLButtonElement;
}

function need<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

export function getElements(root: ParentNode = document): Els {
  return {
    banner: need(root, '#banner'),
    bannerText: need(root, '#banner-text'),
    bannerDismiss: need(root, '#banner-dismiss'),
    list: need(root, '#task-list'),
    empty: need(root, '#empty'),
    toolbar: need(root, '#toolbar'),
    count: need(root, '#count'),
    filters: Array.from(root.querySelectorAll<HTMLButtonElement>('button.filter')),
    clearCompleted: need(root, '#clear-completed'),
    input: need(root, '#new-task'),
    form: need(root, '#add-form'),
  };
}

const BANNER_TEXT: Record<StorageError, string> = {
  none: '',
  'load-corrupt': 'Your saved tasks could not be read, so a backup copy was kept and the list was reset to empty.',
  'save-failed': 'Could not save your tasks. Changes will be lost when you close this tab. Browser storage may be full or blocked.',
  'save-too-large': 'Not saved: the list is over the limit of 5,000 tasks or 1 MB. Delete some tasks (clear completed) to save again, otherwise changes are lost when you close this tab.',
  unavailable: 'Browser storage is unavailable (private mode or blocked). Your tasks will not be saved.',
};

const EMPTY_TEXT = {
  all: 'No tasks yet. Type one above and press Enter.',
  active: 'Nothing left to do.',
  completed: 'No completed tasks yet.',
} as const;

function findFocusable(root: ParentNode, key: string): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>('[data-focus]')) {
    if (el.dataset['focus'] === key) return el;
  }
  return null;
}

function button(label: string, aria: string, action: string, focus: string, cls: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  b.setAttribute('aria-label', aria);
  b.dataset['action'] = action;
  b.dataset['focus'] = focus;
  return b;
}

/** The single render function. Text-only: no HTML strings anywhere (SR-1). */
export function render(state: StoreState, ui: UiState, els: Els): void {
  const doc = els.list.ownerDocument;
  const visible = visibleTasks(state);

  if (ui.editingId !== null && !visible.some((t) => t.id === ui.editingId)) ui.editingId = null;

  // Remember focus and any in-progress edit text before the list is rebuilt.
  const activeEl = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
  const focusKey = activeEl && els.list.contains(activeEl) ? (activeEl.dataset['focus'] ?? null) : null;
  let draft: string | null = null;
  const oldEdit = els.list.querySelector<HTMLInputElement>('input.edit-input');
  if (oldEdit && ui.editingId !== null && oldEdit.closest('li')?.dataset['id'] === ui.editingId) draft = oldEdit.value;

  const items: HTMLElement[] = [];
  for (const task of visible) {
    const li = doc.createElement('li');
    li.className = task.completed ? 'task completed' : 'task';
    li.dataset['id'] = task.id;

    const check = doc.createElement('input');
    check.type = 'checkbox';
    check.className = 'toggle';
    check.checked = task.completed;
    check.setAttribute('aria-label', task.text);
    check.dataset['action'] = 'toggle';
    check.dataset['focus'] = `toggle:${task.id}`;
    li.append(check);

    if (task.id === ui.editingId) {
      const input = doc.createElement('input');
      input.type = 'text';
      input.className = 'edit-input';
      input.maxLength = 200;
      input.value = draft ?? task.text;
      input.setAttribute('aria-label', `Edit task: ${task.text}`);
      input.dataset['action'] = 'edit-input';
      input.dataset['focus'] = `edit-input:${task.id}`;
      li.append(input);
    } else {
      const label = doc.createElement('span');
      label.className = 'label';
      label.textContent = task.text;
      label.dataset['action'] = 'label';
      li.append(label);
      li.append(button('Edit', `Edit ${task.text}`, 'edit', `edit:${task.id}`, 'btn-small'));
    }
    li.append(button('Delete', `Delete ${task.text}`, 'delete', `delete:${task.id}`, 'btn-small btn-danger'));
    items.push(li);
  }
  els.list.replaceChildren(...items);

  // Empty state, counter, filters, clear completed
  const hasAny = state.tasks.length > 0;
  els.empty.hidden = visible.length > 0;
  els.empty.textContent = EMPTY_TEXT[hasAny ? state.filter : 'all'];
  els.toolbar.hidden = !hasAny;
  const left = activeCount(state);
  els.count.textContent = `${left} ${left === 1 ? 'item' : 'items'} left`;
  for (const f of els.filters) f.setAttribute('aria-pressed', String(f.dataset['filter'] === state.filter));
  els.clearCompleted.hidden = completedCount(state) === 0;

  // Storage banner
  const msg = BANNER_TEXT[state.storageError];
  els.banner.hidden = msg === '';
  els.bannerText.textContent = msg;

  // Focus: explicit request first, then restore, then edit-mode focus.
  const wanted = ui.pendingFocus ?? focusKey;
  ui.pendingFocus = null;
  if (wanted !== null) {
    const target = findFocusable(doc, wanted) ?? (wanted !== focusKey ? findFocusable(doc, 'new-task') : null);
    target?.focus();
  }
  if (ui.editingId !== null) {
    const edit = els.list.querySelector<HTMLInputElement>('input.edit-input');
    if (edit && doc.activeElement !== edit) {
      edit.focus();
      if (draft === null) edit.select();
    }
  }
}
