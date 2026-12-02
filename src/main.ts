import { bindEvents } from './events';
import { getElements, render, type UiState } from './render';
import { LocalStorageAdapter } from './storage';
import { createTaskStore } from './store';

const els = getElements();
const store = createTaskStore(new LocalStorageAdapter());
const ui: UiState = { editingId: null, pendingFocus: null };

const refresh = (): void => render(store.getState(), ui, els);

store.subscribe(refresh); // also fires for cross-tab `storage` events
bindEvents(els, store, ui, refresh);
refresh();
els.input.focus();
