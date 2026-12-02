# 02 - System Design: Small To-Do App

| Field | Value |
|---|---|
| Owner | Jensen (System Architect) |
| Approver | zaian |
| Status | Ready for zaian's review and approval |
| Date | 2026-12-02 |
| Input | `docs/01-prd.md` |
| App location | `./` |

## 1. Summary

A static, single-page web app written in vanilla TypeScript, bundled with Vite, storing tasks in the browser's `localStorage`. No server, no database, no auth, no third-party runtime services. All logic lives in one `TaskStore` module behind a `StorageAdapter` interface, and one `render()` function draws the UI from state. Cost is $0/month.

- **Chosen stack:** Vanilla HTML + CSS + TypeScript, Vite build, `localStorage` persistence, Vitest unit tests, Playwright acceptance tests, optional free static hosting (Cloudflare Pages).
- **Scale rung:** Rung 1 (Simple), and the lightest form of it: no server and no database at all. Static files only.

None of the Stack Menu server options (A, B, C, D1, D2) is used: the PRD says single user, single device, offline, no backend. Option A (NestJS + PostgreSQL) is the planned path if sync is ever approved (see section 9).

## 2. Architecture diagram

```mermaid
flowchart LR
    subgraph Browser["User's browser (single device, works offline)"]
        HTML["index.html<br/>static markup + CSP meta"]
        subgraph App["main.ts (bundled by Vite)"]
            UI["UI layer<br/>events.ts: DOM event handlers<br/>render.ts: render(state)"]
            Store["TaskStore<br/>(pure state + actions, validation)"]
            Adapter["StorageAdapter interface<br/>LocalStorageAdapter (MVP)"]
        end
        LS[("localStorage<br/>key: todo-app:v1")]
        HTML --> UI
        UI -- "actions: add/toggle/edit/remove/clear" --> Store
        Store -- "subscribe(state) -> render" --> UI
        Store -- "load() / save(tasks)" --> Adapter
        Adapter -- "getItem / setItem<br/>(try/catch + validate)" --> LS
        LS -. "storage event (other tab)" .-> Adapter
    end

    subgraph Delivery["Delivery (build time only)"]
        GH["GitHub repo"] --> CI["GitHub Actions<br/>install, test, build"]
        CI --> Host["Static host (optional)<br/>Cloudflare Pages / GitHub Pages"]
    end
    Host -- "HTTPS: index.html, JS, CSS (one-time load)" --> HTML

    Future["Future (v2, needs ADR): HttpSyncAdapter<br/>-> NestJS API -> PostgreSQL"]:::future
    Adapter -.-> Future
    classDef future stroke-dasharray: 5 5,color:#666;
```

No AI components and no external APIs in MVP (PRD non-goals).

### Source layout (guidance for builders, not code)

```
todo-app/
  index.html            # shell markup, <meta> CSP, footer storage notice
  src/
    main.ts             # wiring: create adapter + store, subscribe render, bind events
    model.ts            # Task, AppState, Filter types; validation helpers
    store.ts            # TaskStore (pure logic, no DOM)
    storage.ts          # StorageAdapter interface + LocalStorageAdapter
    render.ts           # render(state, uiState) -> DOM (textContent only)
    events.ts           # event delegation, keyboard handling, edit mode
    styles.css
  tests/
    unit/               # Vitest: store.ts, storage.ts, model.ts
    e2e/                # Playwright: US-1..US-7 acceptance tests
  docs/
```

## 3. Developer consultation

| Agent | Suggestion | Reason | Verdict |
|---|---|---|---|
| Tom (ux-frontend) | Vanilla HTML/CSS/TypeScript with Vite, no framework; localStorage as one JSON array; static build. | One page, few controls, no framework weight; `textContent` prevents XSS. Risk of hand-written DOM drift, mitigated by one store module + single `render()` + unit tests. React migration later is cheap. | **Accepted.** Strong reason, matches PRD "smallest stack". One small change: the stored JSON is a versioned envelope `{ version, tasks }` instead of a bare array, so future schema changes can be migrated safely. |
| Elon (backend-dev) | No backend for MVP; static front-end + localStorage. Wrap reads in try/catch, validate JSON, fall back to empty list. Put persistence behind a `TaskStore` interface for future sync (NestJS + Prisma + Postgres). Export/import JSON in v1. | Single user/device, offline, no accounts, no cost. Silent data loss if storage is cleared. | **Accepted.** The `StorageAdapter` interface (section 6) is exactly this seam. Corrupt-data fallback also keeps a backup copy of the bad payload so it is not overwritten silently. NestJS + Postgres recorded as the v2 path. |
| Tim (native-app-dev) | No native app for MVP; static web front-end. Later phone demand -> React Native + Expo reusing TS store logic, only once sync exists. | Store accounts and builds add nothing for one user on one device. | **Accepted.** `store.ts` is kept DOM-free and framework-free so it can be reused by React Native later. Layout is responsive from 360 px, which covers phone browsers for MVP. |
| Khawarizmo (ai-ml-engineer) | No AI in MVP. | PRD non-goal; an LLM needs network, a key and a paid provider. Later AI scope creep needs a backend proxy, costs, data-leak and prompt-injection controls, its own ADR and eval plan. | **Accepted.** No AI component. Any AI request goes through the Director and a separate ADR. |
| Jeff (devops-mlops) | Free static host (Cloudflare Pages or GitHub Pages), one GitHub Actions workflow: install, test, build, deploy on push to `main` with manual approval for production. No backend, DB, secrets or Terraform. Footer notice, CSP header, pinned dependencies. | $0, near-zero ops, CDN fast. Data only in browser storage. | **Accepted.** Cloudflare Pages preferred because it can serve a real CSP header via a `_headers` file; GitHub Pages is the fallback (CSP via `<meta>` only). The PRD's definition of done only requires a local run, so public hosting is optional and comes after Security review. Dependencies pinned via `package-lock.json` and exact versions. |

## 4. Data model

### 4.1 Types

**Task**

| Field | Type | Rules |
|---|---|---|
| `id` | string | `crypto.randomUUID()`; unique; primary key. |
| `text` | string | Trimmed; length 1..200; stored as plain text, never as HTML. |
| `completed` | boolean | Default `false`. |
| `createdAt` | number | Epoch milliseconds at creation. Informational; order comes from array position. |

**Stored document** (the only persisted record)

| Field | Type | Rules |
|---|---|---|
| `version` | number | Schema version. MVP = `1`. |
| `tasks` | Task[] | Array order = display order (new tasks appended, PRD US-1, US-5). |

Example value of `localStorage["todo-app:v1"]`:

```json
{ "version": 1, "tasks": [
  { "id": "6f1c...", "text": "Buy milk", "completed": false, "createdAt": 1764662400000 }
] }
```

**In-memory only (not persisted in MVP)**

| Field | Type | Notes |
|---|---|---|
| `filter` | `"all" \| "active" \| "completed"` | Defaults to `all` on load. |
| `editingId` | string \| null | Which task is in edit mode (UI state, owned by the UI layer, not the store). |
| `storageError` | `"none" \| "load-corrupt" \| "save-failed" \| "unavailable"` | Drives a non-blocking warning banner. |

### 4.2 Keys, indexes, relations

- **Key:** `localStorage` key `todo-app:v1`. One key, one JSON document.
- **Backup key:** `todo-app:v1:corrupt-<epochMs>` holds the raw string if the stored value fails validation (keeps at most 1 backup, newest wins).
- **Indexes:** none needed. Lookups are by `id` over an in-memory array; the list is small (expected < 500 items, < 100 KB vs. a ~5 MB browser quota).
- **Relations:** none. Single flat collection.

### 4.3 Validation on load (US-5 "missing or corrupt")

1. `getItem` throws (storage disabled) -> start empty, `storageError = "unavailable"`, app still works in memory.
2. Key missing -> start empty, no error.
3. `JSON.parse` fails, or shape is wrong (no `version`, `tasks` not an array) -> back up raw value, start empty, `storageError = "load-corrupt"`.
4. Shape is right but some items are invalid -> keep only valid tasks (string `id`, non-empty trimmed `text` cut to 200, boolean `completed`), drop duplicates by `id`. No crash.
5. `version` higher than known -> treat as corrupt (do not overwrite; back up first).

## 5. Internal API contract

There is no network API. The contract is the module interface between UI and logic, plus the storage seam. These signatures are the contract builders implement and QA tests against; wording below is an interface sketch, not implementation code.

### 5.1 StorageAdapter (persistence seam)

| Member | Signature | Behaviour |
|---|---|---|
| `load` | `load(): LoadResult` where `LoadResult = { tasks: Task[]; error: StorageError }` | Never throws. Applies rules in 4.3. |
| `save` | `save(tasks: Task[]): SaveResult` where `SaveResult = { ok: boolean; error: StorageError }` | Never throws. Writes `{ version: 1, tasks }`. Catches `QuotaExceededError` / `SecurityError` and returns `ok: false`. |
| `onExternalChange` | `onExternalChange(cb: (tasks: Task[]) => void): Unsubscribe` | Listens to the `window` `storage` event for key `todo-app:v1` (another tab changed the list) and passes validated tasks. |

Implementations: `LocalStorageAdapter` (MVP), `MemoryStorageAdapter` (unit tests). Future: `HttpSyncAdapter` (v2, only with ADR).

### 5.2 TaskStore (domain logic, no DOM)

| Member | Signature | Behaviour / errors |
|---|---|---|
| `createTaskStore` | `createTaskStore(adapter: StorageAdapter, deps?: { now(): number; newId(): string }): TaskStore` | Calls `adapter.load()` once. `deps` injectable for deterministic tests. |
| `getState` | `getState(): Readonly<StoreState>` | `StoreState = { tasks: readonly Task[]; filter: Filter; storageError: StorageError }`. |
| `subscribe` | `subscribe(listener: (s: StoreState) => void): Unsubscribe` | Listener called after every state change. |
| `add` | `add(text: string): ActionResult` | Trims; rejects empty (`{ ok: false, reason: "empty" }`); rejects > 200 (`"too-long"`, defensive, input also has `maxlength=200`). Appends to end, `completed=false`. |
| `toggle` | `toggle(id: string): ActionResult` | Flips `completed`. Unknown id -> `{ ok: false, reason: "not-found" }`. |
| `edit` | `edit(id: string, text: string): ActionResult` | Trims; empty -> removes the task (US-3); > 200 -> `"too-long"`; unchanged text -> no save. |
| `remove` | `remove(id: string): ActionResult` | Deletes the task, no confirm. |
| `clearCompleted` | `clearCompleted(): ActionResult` | Removes all completed tasks. |
| `setFilter` | `setFilter(f: Filter): void` | In-memory only. |
| Selectors | `visibleTasks(s)`, `activeCount(s)`, `completedCount(s)` | Pure functions; `activeCount` drives "N items left", `completedCount > 0` shows "Clear completed". |

Rules every mutating action follows: (1) validate, (2) create a new tasks array (no in-place mutation), (3) `adapter.save(tasks)` immediately (US-5 "saved at once"), (4) if save fails keep the new in-memory state and set `storageError = "save-failed"`, (5) notify subscribers. `ActionResult = { ok: true } | { ok: false; reason: "empty" | "too-long" | "not-found" }`.

### 5.3 Render flow

```mermaid
sequenceDiagram
    actor U as User
    participant E as events.ts
    participant S as TaskStore
    participant A as LocalStorageAdapter
    participant R as render.ts
    U->>E: Enter in input / click checkbox / dblclick / Delete
    E->>S: add(text) / toggle(id) / edit(id, text) / remove(id)
    S->>S: validate, build new tasks array
    S->>A: save(tasks)
    A-->>S: { ok } or { ok:false, error }
    S-->>R: subscriber(state)
    R->>R: render(state, uiState): rebuild list, counter, filters, banner
    R-->>U: updated DOM, focus restored
```

Render rules:

- **One `render(state, uiState)`** redraws: the task list (filtered), the "N items left" counter (singular "1 item left"), filter buttons (`aria-pressed` on the selected one), "Clear completed" (hidden when 0 completed), and the storage warning banner.
- **Text only:** task text is set with `textContent` / `input.value`. `innerHTML` is banned for any user data (lint rule + Security review check).
- **Event delegation:** one listener on the list container, reading `data-id` from the closest `<li>`. No per-item listeners to leak.
- **Focus management:** `render()` records the focused element (by `data-id` + role) before redrawing and restores it after; after `add`, focus stays in the input (US-1); after `remove`, focus moves to the next item, or the input if the list is empty.
- **Edit mode:** `events.ts` sets `uiState.editingId`; render swaps that item's label for a text input with text selected. Enter/blur -> `store.edit`; Escape -> clear `editingId` without saving (guard so blur after Escape does not save).
- **Accessibility:** native `<input type="checkbox">` and `<button>` elements with `aria-label` that includes the task text (e.g. "Delete Buy milk"); list is a `<ul>`; counter in an `aria-live="polite"` region; visible focus ring; WCAG AA contrast checked by axe in Playwright.
- **Performance:** full list rebuild is fine for < 500 items (well under 16 ms). If lists ever exceed ~1,000 items, switch to keyed diffing or migrate to a framework.

## 6. Non-functional requirements

| Area | Target | How |
|---|---|---|
| Load time | < 1 s on a normal laptop (PRD). Target JS + CSS < 30 KB gzipped. | No framework, Vite production build, no web fonts. |
| Action latency | Each action renders in < 50 ms (PRD budget is 3 s for the human). | Synchronous localStorage write; small DOM. |
| Availability | Works offline once loaded; local run has no dependency at all. Hosted copy inherits host CDN availability (~99.9%+). | Static files. Offline reload after first visit needs a service worker, which is deliberately out of scope (PWA is v2); a local run or cached page covers MVP. |
| Data durability | 0 data-loss bugs in QA across reload/restart. | Save on every action, validate on load, back up corrupt data, warning banner on save failure, footer notice that data lives only in this browser. Export/import in v1. |
| Browsers | Current Chrome, Edge, Firefox, Safari. | ES2020 target; `crypto.randomUUID` is available in all four current versions. |
| Security | No XSS; strict CSP; no third-party scripts. | `textContent` only; CSP `default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'` (+ `frame-ancestors 'none'` when served as a header); pinned dependencies; `npm audit` in CI. |
| Privacy | No data leaves the device. | No analytics, no network calls at runtime. |
| Run command | One line (PRD DoD). | `npm install && npm run dev` for development; `npm run build && npm run preview` for the production build. Exact wording owned by devops-mlops in T8. |

### Monthly cost

| Item | Launch | 10x usage |
|---|---|---|
| Hosting (Cloudflare Pages / GitHub Pages free tier) or local only | $0 | $0 (static files on CDN; 10x users still far inside free bandwidth limits) |
| Backend, database, auth, AI | $0 (none) | $0 (none) |
| CI (GitHub Actions, public or free-tier minutes) | $0 | $0 |
| Optional custom domain | ~$1/month (~$10-12/year), only if wanted | same |
| **Total** | **$0/month** (about $1 with a custom domain) | **$0/month** |

Usage growth does not raise cost because all compute and storage run on the user's own device.

## 7. ADR-001: Static front-end with localStorage, no backend

- **Context:** PRD requires single user, single device, offline, no login, no third-party services, no cost; Director asks for the smallest stack and an ADR for any backend.
- **Decision:** Vanilla TypeScript + Vite static app, `localStorage` behind a `StorageAdapter`, all logic in a DOM-free `TaskStore`.
- **Alternatives rejected:**
  - React / Vue: adds ~40+ KB and build concepts for one page with five controls. Revisit if the UI grows past ~10 components or gets a second screen.
  - IndexedDB: async API and more code for data that fits easily in localStorage (< 100 KB). Revisit if data passes ~2 MB or attachments appear.
  - Any backend (Option A NestJS + Postgres, Option C serverless): violates PRD constraints, adds cost and auth. Planned for v2 sync only.
  - Plain JS without TypeScript or build step: possible, but TypeScript types make the store contract checkable and Vite costs nothing to run.
- **Consequences:** $0 and near-zero ops; data is tied to one browser profile and can be lost if storage is cleared (mitigated in section 8); sync later needs a new adapter plus a backend, without rewriting UI or store.

## 8. Initial risks (for the Director's risk register)

| ID | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | Browser storage cleared (user clears site data, Safari evicts script-writable storage after ~7 days without a visit, private mode) -> all tasks lost. | Medium | High | Footer notice "Tasks are saved only in this browser"; save-failure banner; v1 export/import JSON; consider `navigator.storage.persist()` request in v1. | ux-frontend, Director |
| R2 | XSS through task text rendered as HTML. | Low | High | `textContent` only, `innerHTML` banned by lint, strict CSP, Security review (T7). | security-engineer |
| R3 | Corrupt or old-schema data crashes the app or gets overwritten. | Low | High | Validation rules in 4.3, backup key before reset, versioned envelope, unit tests with malformed fixtures. | ux-frontend, qa-engineer |
| R4 | Two tabs open: last write wins, edits in one tab silently overwrite the other. | Medium | Medium | `storage` event listener reloads state in other tabs (`onExternalChange`); e2e test with two pages. | ux-frontend |
| R5 | Hand-written DOM updates drift from state, or full re-render loses focus/edit state (a11y regression). | Medium | Medium | Single `render()`, focus-restore rule, Playwright keyboard-only tests for US-7, axe checks. | ux-frontend, qa-engineer |
| R6 | Scope creep (sync, AI, mobile app) pushes the design up the ladder early. | High | Medium | PRD "Out" list; any backend/AI/native work needs a new ADR and zaian approval. | Director |
| R7 | Supply-chain risk in dev dependencies (Vite, Vitest, Playwright). | Low | Medium | Exact pinned versions, lockfile committed, `npm audit` in CI, no runtime dependencies shipped. | devops-mlops, security-engineer |
| R8 | Storage quota exceeded or storage disabled -> saves fail. | Low | Medium | `save()` never throws; in-memory state kept; warning banner; 200-char limit keeps data tiny. | ux-frontend |

## 9. Scale plan

Current: **Rung 1 (Simple)**, static files only. It meets every PRD requirement, so no higher rung is justified.

| Trigger (any one) | Move to | What changes |
|---|---|---|
| zaian approves multi-device sync, accounts or sharing (PRD v2) | Rung 1 with a backend: Option A, NestJS + PostgreSQL monolith on managed hosting (e.g. one small container + managed Postgres, about $10-25/month) | Add `HttpSyncAdapter` behind the existing `StorageAdapter`; add auth; OpenAPI 3.1 contract for `/tasks`; keep localStorage as offline cache. Needs ADR-002. |
| Mobile app demand after sync exists | Add React Native + Expo client | Reuse `store.ts` and `model.ts` unchanged. |
| Synced users > ~10k or API > ~200 req/s sustained | Rung 2 | Redis cache, background worker for sync conflicts, read replica, CDN already in place. |
| API > ~2k req/s or data > ~50 GB | Rung 3 | Split services by domain, event bus, partition by user id. Not expected for this product. |

## 10. Handoff

**From:** architect (Jensen)  ->  **To:** zaian (approval), then ux-frontend
**Task:** System design and ADR-001 for the small to-do app MVP
**Status:** done, waiting for approval

**What I did**
- Chose the smallest stack that meets the PRD, recorded developer opinions and verdicts, defined the data model, the `TaskStore` / `StorageAdapter` contract and render flow, NFRs, cost and risks.

**Files / links**
- `docs/01-prd.md` (input)
- `docs/02-system-design.md` (this file)

**Decisions made (and why)**
- Static vanilla TypeScript + Vite + localStorage (ADR-001): meets all PRD constraints at $0.
- Versioned storage envelope and corrupt-data backup: protects against R1/R3 at almost no cost.
- Cloudflare Pages preferred over GitHub Pages: real CSP header support. Hosting optional for MVP.

**Open questions / risks for the next agent**
- zaian: confirm hosting is wanted for MVP, or local-only run is enough.
- zaian: confirm the multi-tab sync (R4 mitigation) stays in MVP; it is small (about 0.25 day).

**Definition of done for the next step**
- zaian approves or requests changes. After approval, ux-frontend starts T3/T4 against sections 4 and 5; qa-engineer builds tests from section 5 and the PRD acceptance criteria.

---

**System design ready for zaian's review and approval.**

---

## Gate 1 decisions (zaian, 2026-12-02)

Design **approved as recommended**, including the threat-model changes (SR-3, SR-5/6, SR-8, SR-14).

1. **Hosting:** prepare a Cloudflare Pages deploy (own `*.pages.dev` subdomain; Cloudflare Git integration preferred). **No production deploy without zaian's explicit OK.**
2. **Cross-tab sync:** in MVP scope (`storage` event, same validation path as load).
3. **RR-1 accepted:** tasks stored unencrypted in browser storage; mitigation is the footer notice.
