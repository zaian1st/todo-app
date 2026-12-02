# Handoff

**From:** ux-frontend (Tom)  →  **To:** qa-engineer
**Task:** Build the to-do app MVP (T3, T4, T5) per docs 01, 02 (incl. Gate 1 decisions) and 03
**Status:** done

## What I did
- Vanilla HTML/CSS/TypeScript + Vite app, no runtime dependencies. All 7 user stories implemented (add, toggle, edit, delete, persist, filter + clear completed, keyboard/a11y/responsive from 360 px).
- `TaskStore` (DOM-free) + `StorageAdapter` (`LocalStorageAdapter`, `MemoryStorageAdapter`) exactly per section 5 of the design; one `render()`; event delegation; focus management (after delete/filter-toggle focus moves to the neighbouring item or the input; Escape returns focus to the Edit button).
- Saved data `{ version: 1, tasks }`, validated on every read through one function (`parseStoredPayload`): used by `load()` and the cross-tab `storage` event. Corrupt data is backed up (`todo-app:v1:corrupt-<ms>`, one backup max) before the list resets.
- Security requirements implemented: SR-1/2 (textContent only), SR-3 (exact CSP injected into the **production build only** via a Vite plugin), SR-4 (ESLint bans innerHTML/outerHTML/insertAdjacentHTML/createContextualFragment/document.write/DOMParser/eval/new Function/string timers/URL and on* setAttribute), SR-5/6/7 (caps 5,000 tasks / 1 MB, allowlist copy, one backup), SR-11 (exact pins, `.npmrc save-exact`, zero `dependencies`), SR-16 (footer notice), SR-17 (lint bans fetch/XHR/WebSocket/sendBeacon), SR-18 (`host: 'localhost'` in dev and preview).
- Results: `npm test` 49 passed (3 files), `npm run lint` clean (also verified it fails on a file containing innerHTML, DOMParser, fetch, eval), `npm run build` OK (tsc + vite; JS 9 KB / CSS 3.3 KB, about 4.5 KB gzipped), `npm audit` 0 vulnerabilities. Smoke-tested the production build in a browser: XSS payload rendered as literal text, no console CSP violations.

## Files / links
- App root: `./`
- `src/` model.ts (types, validation), storage.ts, store.ts, render.ts, events.ts, main.ts, styles.css; `index.html`; `public/favicon.svg`
- `tests/unit/` store.test.ts, storage.test.ts, render.test.ts (Vitest; jsdom for the last two). `tests/e2e/` is empty for you.
- Config: `vite.config.ts` (CSP plugin, localhost binding, vitest), `eslint.config.js`, `tsconfig.json`, `.npmrc`
- Commands: `npm install`, `npm run dev`, `npm test`, `npm run lint`, `npm run build`, `npm run preview` (serves `dist/`, localhost:4173 by default)

## Decisions made (and why)
- TypeScript pinned to 6.0.3, not 7.x: typescript-eslint 8.74 peer range is `<6.1.0`.
- Stored `version` other than exactly `1`, more than 5,000 items, or payload over 1,048,576 chars counts as corrupt (backup, empty list, banner). Individual bad items or duplicate ids are dropped silently, no banner.
- Invalid or corrupt payloads arriving via the `storage` event are ignored (tab keeps its current list, no backup written); a removed key or `localStorage.clear()` in another tab empties the list.
- Added a small `dismissError()` on the store plus a Dismiss button on the warning banner (not in the contract; additive). Save-failure banner clears itself on the next successful save.
- Whitespace-only input is cleared on submit; a task over 200 chars cannot be typed (maxlength) and the store also rejects it.
- Edit commits on blur, so clicking another button while editing commits first (the re-render can swallow that first click, minor).
- Dark mode, export/import, PWA are out of MVP (v1/v2).

## Open questions / risks for the next agent
- For QA: stable hooks are `#new-task`, `#add-form`, `#task-list li[data-id]`, `.toggle` (checkbox), `button[data-action=edit|delete]`, `.edit-input`, `#count`, `button.filter[data-filter]` (`aria-pressed`), `#clear-completed`, `#banner` (`role=alert`). Checkbox aria-label is the task text; Edit/Delete aria-labels are `Edit <text>` / `Delete <text>`.
- The CSP exists only in `dist/index.html` (production build); dev has none by design. Verify C-5/C-8 against `npm run build && npm run preview`. `frame-ancestors` and the other SR-9 headers (`_headers`) are not created, devops-mlops owns them.
- Not tested in real Safari/Firefox, and no axe or manual screen-reader pass yet (contrast chosen for AA by calculation only).
- To reproduce C-9 in Playwright: stub `Storage.prototype.setItem` to throw before load; app should show the banner and keep working in memory.
- Nothing deployed, nothing committed (`todo-app/` is still untracked).

## Definition of done for the next step
- Playwright E2E covering US-1..US-7 plus C-2, C-3, C-4, C-8, C-9 pass against the production build; axe finds no AA violations; keyboard-only run of every action works at 360 px and desktop widths; CI wiring handed to devops-mlops.

## Round 2 — security fixes
- F-2: ESLint now also bans window/globalThis/self `.fetch`, any `.href =` assignment, `.cssText`, `setAttributeNS` with on* or non-literal names, `setAttribute` with a non-literal name, `setTimeout`/`setInterval` (bare or via window/globalThis/self) with a non-function first arg, and `Worker`/`SharedWorker` (global + `new`). Each was proven on a throwaway probe file (all fired), then deleted.
- F-3: `save()` refuses more than 5,000 tasks or a serialized payload over 1,048,576 chars and returns the new error `save-too-large` without touching the stored copy, so the last good save stays loadable. A banner explains it (5,000 tasks / 1 MB, delete or clear completed). The in-memory list keeps working; the banner clears after the next successful save. Unit tests added (storage and store).
- For devops/docs: the new banner text is in `src/render.ts`; no changes were made to `.github/`, `.gitignore`, `public/` or other docs.
