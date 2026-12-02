# Final System Design: Small To-Do App

**Prepared by:** Director (Ahmed Tarek), with Jensen (architect), Tom (ux-frontend), Abu Shakk (qa-engineer), Ali Baba (security-engineer), Jeff (devops-mlops), and consultation input from Elon (backend-dev), Tim (native-app-dev), Khawarizmo (ai-ml-engineer)
**Reviewer and approver:** zaian · **Date:** 2026-12-02
**Repository:** `zaian1st/todo-app` (public, to be created). Nothing is committed, pushed or deployed yet.
**Decision:** ☐ Approved ☐ Approved with changes ☐ Rejected

| Source | What it holds |
|---|---|
| `docs/01-prd.md` | PRD, RICE ranking, MVP scope, sprint plan |
| `docs/02-system-design.md` | Architecture, data model, internal API contract, ADR-001, Gate 1 decisions |
| `docs/03-threat-model.md` | STRIDE threats T1-T12, SR-1..SR-18, checks C-1..C-12, RR-1..RR-4 |
| `docs/04-security-review.md` | Findings F-1..F-6, round-2 re-check (section 8) |
| `docs/05-deploy-plan.md` | Cloudflare Pages setup, rollback, GitHub settings, post-deploy checks |
| `docs/handoff-ux-frontend.md`, `docs/handoff-qa.md`, `docs/handoff-devops.md` | Build, test and delivery handoffs |
| `README.md` | Run, test, build, deploy, data-loss notice |

---

## 1. Summary

A fast, zero-friction personal to-do list in the browser: open it, type a task, tick it off, and the list is still there tomorrow. Target user is one person on one device (zaian first); no accounts, sync or sharing.
MVP scope: add, complete/un-complete, edit, delete, local persistence with corrupt-data recovery, All/Active/Completed filters with Clear completed, keyboard and WCAG AA accessibility from 360 px to desktop, plus cross-tab sync (Gate 1).
Stack: static vanilla TypeScript + Vite single page, tasks in `localStorage`, zero runtime dependencies, no server, no network calls at runtime. Bundle about 4.5 KB gzipped.
Delivery: GitHub Actions CI (lint, typecheck, unit, build, audit, Gitleaks, CodeQL, E2E on 3 browsers); hosting on Cloudflare Pages `*.pages.dev` via Git integration, only after zaian's explicit OK.
Cost: $0/month at launch and at 10x usage.

**Status at a glance**

| Item | Status |
|---|---|
| Build (all 7 user stories) | Done |
| Unit tests | 53/53 pass |
| E2E + axe | 141/141 pass on Chromium, Firefox, WebKit (round 1); Chromium 47/47 after round-2 fixes |
| Accessibility (axe WCAG 2.0/2.1 A+AA) | 0 violations, all states, desktop and 360 px |
| `npm audit` | 0 vulnerabilities |
| Secret scan (36 files to be staged) | Clean |
| Security findings F-1..F-6 | All fixed; F-2 has an Info-level residual (optional, ux-frontend); F-6 GitHub settings need zaian |
| First push + first CI run | **Open** (Gitleaks and CodeQL must go green) |
| GitHub branch protection, secret scanning, push protection | **Open** (zaian, right after first push) |
| Cloudflare Pages deploy | **Awaiting zaian's OK** |
| Live header and origin checks (C-6, C-7) | **Open** (after deploy) |

## 2. Requirements

**User stories (all Must except US-6 Should; all implemented and covered by E2E)**

| ID | Story | Key acceptance criteria |
|---|---|---|
| US-1 | Add a task | Enter or Add; trimmed; empty rejected; max 200 chars; input clears and keeps focus |
| US-2 | Complete / un-complete | Checkbox toggles; struck-through muted text; "N items left" updates |
| US-3 | Edit a task | Double-click or Edit; Enter/blur saves, Escape cancels; empty text deletes |
| US-4 | Delete a task | Delete button, immediate, no confirm |
| US-5 | Persistence | Saved on every action; survives reload/restart; corrupt or missing data starts empty without crashing |
| US-6 | Filter and clear | All / Active / Completed; Clear completed hidden when none |
| US-7 | Accessibility | Keyboard-only for every action; accessible labels; WCAG AA contrast; usable from 360 px |

**Non-goals (MVP):** accounts, login, cloud sync, sharing; due dates, reminders, priorities, tags, sub-tasks; AI; native mobile apps; analytics.

**Roadmap:** v1 = export/import JSON, drag-to-reorder, due dates, dark mode. v2 = accounts + sync (NestJS + PostgreSQL, ADR-002 and a new threat model), PWA / React Native client. AI only on request with its own ADR.

**Success metrics:** all 7 stories pass QA (met); each core action under 3 s for a new user (met by design, actions render in well under 50 ms); 0 data-loss bugs across reload/restart in QA (met; F-3 closed the one write/read mismatch found); page load under 1 s and no console errors (met locally; to confirm on the hosted URL); zaian uses it for a week (pending).

**Constraints:** single user, single device, no backend, no login, no third-party services, $0; current Chrome, Edge, Firefox, Safari; Node 20.19+ for builds.

## 3. Architecture

```mermaid
flowchart LR
    subgraph Browser["User's browser (single device, works offline once loaded)"]
        HTML["index.html<br/>CSP meta (production build)"]
        subgraph App["main.ts (bundled by Vite)"]
            UI["events.ts + render.ts<br/>textContent only, one render()"]
            Store["TaskStore (store.ts)<br/>pure state + actions, DOM-free"]
            Adapter["StorageAdapter<br/>LocalStorageAdapter"]
            Model["model.ts<br/>parseStoredPayload (one validator)"]
        end
        LS[("localStorage<br/>todo-app:v1<br/>+ 1 corrupt backup key")]
        HTML --> UI
        UI -- "add / toggle / edit / remove / clear" --> Store
        Store -- "subscribe -> render" --> UI
        Store -- "load / save" --> Adapter
        Adapter -- "validate on every read" --> Model
        Adapter -- "getItem / setItem (try/catch, size caps)" --> LS
        LS -. "storage event (other tab), same validator" .-> Adapter
    end

    subgraph Delivery["Build and delivery"]
        GH["GitHub repo zaian1st/todo-app (public)"] --> CI["GitHub Actions ci.yml<br/>lint, unit, build, audit / gitleaks / codeql / e2e x3"]
        GH -- "Cloudflare GitHub app (repo-scoped, no token in GitHub)" --> CF["Cloudflare Pages build<br/>npm run build -> dist/ + _headers"]
    end
    CF -- "HTTPS + security headers, own *.pages.dev origin" --> HTML

    Future["v2 only, needs ADR-002:<br/>HttpSyncAdapter -> NestJS API -> PostgreSQL"]:::future
    Adapter -.-> Future
    classDef future stroke-dasharray: 5 5,color:#666;
```

**Chosen stack:** vanilla HTML + CSS + TypeScript 6.0.3, Vite 8.4.1, `localStorage`, Vitest 5.1.2 (unit), Playwright 1.65.2 + axe-core (E2E/a11y), ESLint 10 with sink and network bans, GitHub Actions, Cloudflare Pages. All dev dependencies exact-pinned, zero runtime `dependencies`.

**Scale rung:** Rung 1 (Simple), lightest form: static files only, no server, no database (ADR-001).

| Trigger (any one) | Move to |
|---|---|
| zaian approves multi-device sync, accounts or sharing | Rung 1 with backend: NestJS + PostgreSQL monolith (~$10-25/month), `HttpSyncAdapter` behind the existing seam, ADR-002 + new threat model |
| Phone app demand after sync exists | React Native + Expo client reusing `store.ts` / `model.ts` |
| Data per user > ~2 MB or attachments | IndexedDB adapter |
| UI > ~10 components or a second screen; lists > ~1,000 items | Keyed diffing or a framework (React) |
| Synced users > ~10k or > ~200 req/s | Rung 2 (cache, worker, read replica) |

**Developer consultation**

| Agent | Suggestion | Reason | Verdict |
|---|---|---|---|
| Tom (ux-frontend) | Vanilla TS + Vite, no framework, localStorage, static build | One page, few controls; `textContent` prevents XSS | Accepted, with a versioned `{ version, tasks }` envelope for safe migrations |
| Elon (backend-dev) | No backend; try/catch + validate + empty fallback; persistence behind an interface; export/import in v1 | Single user/device, offline, $0 | Accepted; `StorageAdapter` is the seam; corrupt payload backed up, not overwritten; NestJS + Postgres recorded as v2 path |
| Tim (native-app-dev) | No native app; React Native + Expo later, only after sync | Store accounts add nothing for one user on one device | Accepted; `store.ts` kept DOM- and framework-free; responsive from 360 px |
| Khawarizmo (ai-ml-engineer) | No AI in MVP | PRD non-goal; needs network, key, paid provider, new threat surface | Accepted; any AI request needs a Director decision and its own ADR |
| Jeff (devops-mlops) | Free static host, one CI workflow, pinned deps, CSP header | $0, near-zero ops | Accepted; Cloudflare Pages over GitHub Pages because it sends real headers (`_headers`) and gives a dedicated origin (SR-8) |
| Ali Baba (security-engineer) | Dedicated origin, Trusted Types in CSP, size caps on load, Git-integration deploy (no token) | Shared-origin and supply-chain threats T2/T3 | Accepted at Gate 1 (SR-3, SR-5/6, SR-8, SR-14) |

**ADR index**

| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Static vanilla TS + Vite + localStorage behind `StorageAdapter`, no backend (`docs/02-system-design.md` section 7) | Approved at Gate 1 |
| Gate 1 decisions | Cloudflare Pages `*.pages.dev` via Git integration, no production deploy without zaian's OK; cross-tab sync in MVP; RR-1 accepted | Approved 2026-12-02 |
| ADR-002 (future) | Sync backend | Not started; required before any v2 work |

**Code review gate (Director, Tech Lead hat): APPROVE.** Matches the approved design and contract: DOM-free `TaskStore`, one validator (`parseStoredPayload`) for load and `storage` events, allowlist copy into `Task` objects, immutable updates with save on every action, `save()` never throws and refuses payloads the read path would reject (F-3), no unsafe sinks or network APIs, tests present at unit and E2E level, all security findings closed or at Info residual. Non-blocking notes for v1: (a) blur-commit during edit can swallow the first click on another button (by design, minor UX); (b) in a `save-too-large` state, an incoming change from another tab replaces this tab's unsaved in-memory tasks (edge case behind an existing banner); (c) `src` / `action` / `formAction` assignment lint ban (F-2 residual).

## 4. Data model and API contract

**Entities**

| Entity | Fields | Rules |
|---|---|---|
| Task | `id` string, `text` string, `completed` boolean, `createdAt` number | `id` from `crypto.randomUUID()` (1..64 chars); `text` trimmed 1..200, plain text only; array order = display order |
| Stored document | `{ version: 1, tasks: Task[] }` under key `todo-app:v1` | Exactly `version === 1`; at most 5,000 tasks; serialized at most 1,048,576 chars |
| Corrupt backup | `todo-app:v1:corrupt-<epochMs>` | Raw string, one backup max, never rendered |
| In-memory UI state | `filter`, `editingId`, `storageError` (`none`, `load-corrupt`, `save-failed`, `save-too-large`, `unavailable`) | Not persisted |

**Indexes / relations:** none; one flat collection, lookups by `id` over a small in-memory array.

**Internal contract (no network API):**
- `StorageAdapter`: `load(): LoadResult`, `save(tasks): SaveResult`, `onExternalChange(cb): Unsubscribe`. Never throws. Implementations: `LocalStorageAdapter`, `MemoryStorageAdapter` (tests).
- `TaskStore`: `getState`, `subscribe`, `add`, `toggle`, `edit`, `remove`, `clearCompleted`, `setFilter`, plus additive `dismissError`, `destroy`. Returns `ActionResult = { ok: true } | { ok: false, reason: 'empty' | 'too-long' | 'not-found' }`.
- Selectors: `visibleTasks`, `activeCount`, `completedCount`.

**Load rules:** storage unavailable -> empty, in-memory only, banner; key missing -> empty; bad JSON, wrong shape, wrong version, over caps -> back up raw, empty, banner; individual bad items or duplicate ids dropped silently.

**Auth model:** none. Trust boundary is the browser origin, so the app must have its own origin (SR-8). Data is plaintext in the browser profile (RR-1, accepted).

## 5. AI design

Not applicable. No models, prompts, retrieval, tools or AI evals in MVP (PRD non-goal; ai-ml-engineer concurred). Any future AI feature needs a backend proxy, cost and data-leak controls, prompt-injection threat model, eval plan and its own ADR. Cost per request: $0 (no AI).

## 6. Frontend and mobile

- **Screen:** one page: header, add form (`#new-task`, `maxlength=200`, autofocus), task list (`ul#task-list`, `li[data-id]` with checkbox, label, Edit and Delete buttons), footer with "N items left" (`aria-live="polite"`), filter buttons (`aria-pressed`), Clear completed, warning banner (`role=alert`, Dismiss), and the storage notice: saved only in this browser, not encrypted, do not store passwords or secrets.
- **Interaction:** event delegation on the list; focus restored after every render (stays in input after add, moves to neighbour after delete, Edit button after Escape).
- **Design tokens:** plain CSS (`src/styles.css`), no web fonts, WCAG AA contrast chosen by calculation and confirmed by axe; visible focus ring. No dark mode (v1).
- **Platforms:** current Chrome, Edge, Firefox, Safari; responsive from 360 px. Build output JS 9 KB + CSS 3.3 KB (about 4.5 KB gzipped).
- **Mobile approach:** responsive web only for MVP. No native app or PWA (service worker out of scope); React Native + Expo is the planned path once sync exists.

## 7. Infrastructure and delivery

- **Hosting:** Cloudflare Pages free plan, own `<project>.pages.dev` origin, production branch `main`, build `npm run build`, output `dist`, `NODE_VERSION=22`. Cloudflare GitHub app limited to `todo-app` only; no Cloudflare token stored in GitHub (SR-14 N/A). PR branches get unlisted preview URLs. Cloudflare Web Analytics stays off (it would inject a script and break the CSP).
- **Security headers (`public/_headers`, copied to `dist/`):** SR-3 CSP plus `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, HSTS 1 year, `Cross-Origin-Opener-Policy: same-origin`; `Cache-Control: no-cache` on `/` and `/index.html`, immutable 1 year on `/assets/*`.
- **CI (`.github/workflows/ci.yml`, GitHub Actions):** workflow-level `permissions: contents: read`; all actions SHA-pinned; `persist-credentials: false`; no `pull_request_target`; `npm ci --ignore-scripts`. Jobs: `lint, unit, build` (lint, typecheck, unit, build, `npm audit --audit-level=high`), `gitleaks` (full history), `codeql (javascript-typescript)` (`security-extended`, `security-events: write` on that job only), `e2e (chromium|firefox|webkit)` with report artifacts. Dependabot (`.github/dependabot.yml`) for npm and github-actions, weekly, grouped.
- **Environments:** local (`npm run dev`, localhost only), PR preview (`<hash>.<project>.pages.dev`), production (`<project>.pages.dev`).
- **Release process:** PR -> CI green (required checks) -> merge to `main` -> Cloudflare builds and deploys. First production deploy only with zaian's explicit OK, followed by the live checks in `docs/05-deploy-plan.md` section 6.
- **Rollback:** Cloudflare "Rollback to this deployment" (about 1 minute, no rebuild), or `git revert` on `main`. User data is never touched by a rollback; the real release risk is a storage-format change, so `version: 1` handling must stay intact.
- **Monitoring:** Cloudflare build-failure emails; GitHub Dependabot and code-scanning alerts; optional free external uptime ping. No runtime telemetry by design (SR-10).
- **Backups:** the Git repo is the whole system (redeploy to recover). User data has no server backup; mitigated by the footer notice now and export/import JSON in v1.

## 8. Quality

**QA gate results (local, Windows, Node 22)**

| Gate | Result |
|---|---|
| Lint (ESLint incl. unsafe-sink and network bans) | Pass |
| Typecheck | Pass |
| Unit (Vitest, 3 files) | 53/53 pass (49 in round 1 + 4 F-3 tests in round 2) |
| Build | Pass; `dist/_headers` identical to `public/_headers` |
| `npm audit` | 0 vulnerabilities (any level) |
| E2E round 1 (Playwright, production build) | 141/141: Chromium 47/47, Firefox 47/47, WebKit 47/47 |
| E2E after round-2 fixes | Chromium 47/47; Firefox and WebKit re-run happens on the first CI run |
| axe WCAG 2.0/2.1 A+AA | 0 violations: empty, populated, completed filter, edit mode, banner, 360 px |
| App bugs found by QA | None |
| AI evals | n/a |

**E2E coverage:** US-1..US-7 acceptance criteria; persistence across reload; corrupt storage (invalid JSON, wrong shape, version 2 or string, 10,000 items, over 1 MB, single backup, banner, dismiss); prototype-pollution payloads; C-2 XSS payloads via add, edit and reload; C-4 cross-tab sync incl. malicious payloads; C-5 exact CSP string; C-8 no non-same-origin requests; C-9 quota and SecurityError stubs; keyboard-only run of every action; 360 px layout.

**Not covered:** real iOS/Android devices and real Safari (WebKit is Playwright's build); manual screen-reader pass (axe catches roughly a third of WCAG issues); live response headers (C-6/C-7, need a hosted URL); CI on GitHub runners (not yet pushed).

**Watch item:** Firefox/localhost flake. On Windows, `vite preview` with `host: 'localhost'` binds only `[::1]` and Firefox sometimes resolves to IPv4 (`NS_ERROR_CONNECTION_REFUSED`). Mitigated by `retries: 1` and capped workers (4 local, 2 CI). If it recurs on Linux runners, set `--host 127.0.0.1` for the Playwright `webServer` in CI only, keeping SR-18 locally.

## 9. Security

**Threat model summary (`docs/03-threat-model.md`):** no server, account, secret or runtime network call, so the surface is small. Realistic threats: stored XSS via task text (T1), shared-origin access to `localStorage` (T2), compromised dependency or CI step (T3), malformed stored data (T4), HTTP/lookalike delivery (T5), local plaintext exposure (T6, accepted). Controls: SR-1..SR-18 (textContent only, strict CSP with Trusted Types, lint bans, one allowlist validator with caps, dedicated origin, security headers, pinned deps, SHA-pinned least-privilege CI, secret and SAST scanning, localhost-only dev server).

**Findings and status (`docs/04-security-review.md`, re-check section 8)**

| ID | Severity | Finding | Status | Owner |
|---|---|---|---|---|
| F-1 | Medium | Gitleaks, SAST and Dependabot missing from CI | Fixed (Gitleaks + CodeQL jobs, `dependabot.yml`); live confirmation on first CI run | qa-engineer |
| F-2 | Low | Lint sink/network bans easy to bypass | Mostly fixed; **Info residual**: `setTimeout(stringVar)`, `img.src =`, `form.action =`, `location.assign()`, `window.open()`, computed keys not linted. Blocked at runtime by CSP; CodeQL covers computed-key and string-timer forms. Optional fix, no deadline | ux-frontend |
| F-3 | Low (CVSS 2.5) | Write path could save data the read path rejects (silent reset) | Fixed: `save()` refuses over 5,000 tasks or 1 MB (`save-too-large`), last good list survives; 4 unit tests | ux-frontend |
| F-4 | Low | `.gitignore` missing secret/local file patterns | Fixed | devops-mlops |
| F-5 | Info | Local absolute paths in docs | Fixed | Director |
| F-6 | Info | CI/repo hardening | Fixed in code (`npm ci --ignore-scripts`); **open for zaian**: branch protection, secret scanning, push protection | devops-mlops / zaian |

**Requirement status:** SR-1..SR-7, SR-11..SR-13, SR-16..SR-18 pass. SR-9 passes statically (`_headers` matches the build CSP plus `frame-ancestors`). SR-8, SR-10 (host part) and checks C-6/C-7 are pending a deploy. SR-14 and SR-15 are N/A (no deploy token, no custom domain).

**Security verdict:** safe to publish to a public repo (no High or Critical findings, secret scan clean, no regressions in round 2).

**Residual risk:** RR-1 plaintext tasks in the browser profile (Low, accepted at Gate 1); RR-2 clickjacking only applies to the GitHub Pages fallback (not used); RR-3 data loss from storage eviction (Medium, availability); RR-4 v2 changes the model entirely (new threat model required); RR-5 scanners unconfirmed until first CI run (Low); RR-6 large-list reset (closed by F-3); F-2 Info residual.

## 10. Risk register

Likelihood and impact: L / M / H. Ordered by severity.

| # | Risk | Area | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|---|
| 1 | Browser storage cleared or evicted (site-data clear, Safari ~7-day eviction, private mode, new device) -> all tasks lost (R1, RR-3) | tech | M | H | Footer notice and README data-loss notice; save-failure banner; v1 export/import JSON (reusing the SR-6 validator); consider `navigator.storage.persist()` in v1 | ux-frontend, Director |
| 2 | Public repo exposed before branch protection, secret scanning and push protection are on (direct pushes, unreviewed fork PRs, accidental secret commit) | security | M | M | Enable settings in `docs/05-deploy-plan.md` section 5 immediately after the first push; require PR + CI checks; block force push; fork PR approval for first-time contributors; Gitleaks in CI | zaian, devops-mlops |
| 3 | First CI run fails or security scans never go green (Playwright browser deps on runner, CodeQL availability, untested workflow) -> no scanning or E2E gate on `main` (RR-5) | timeline | M | M | Workflow validated with `@action-validator/cli`; fix forward on first run; add jobs as required checks only after they pass once; no deploy until green | qa-engineer, devops-mlops |
| 4 | Compromised dev dependency or GitHub Action injects code into the build (T3, R7) | security | L | H | Exact pins + lockfile with sha512 integrity, `npm ci --ignore-scripts`, `npm audit` and signatures verified, SHA-pinned actions, zero runtime deps, Dependabot, CodeQL, least-privilege workflow permissions | devops-mlops, security-engineer |
| 5 | Stored XSS via task text or a new unsafe sink (T1, R2) | security | L | H | `textContent` only; ESLint sink bans; strict CSP + Trusted Types; CodeQL; C-2 E2E payload tests; F-2 residual is Info only | ux-frontend, security-engineer |
| 6 | Production deploy goes live without the security headers or on a shared origin (header misconfig, `_headers` not applied, wrong project) | security | L | M | Deploy only after zaian's OK; C-6/C-7 passive header and origin checks on production and one preview URL; rollback in about 1 minute | security-engineer, devops-mlops |
| 7 | `_headers` CSP and build CSP in `vite.config.ts` drift apart | security | M | L | Keep them in sync in the same commit; E2E asserts the exact meta CSP; C-6 compares header to meta CSP after deploy | devops-mlops |
| 8 | Firefox/WebKit regressions from round-2 changes not yet re-run (only Chromium 47/47 after round 2) | tech | L | M | First CI run executes the full 3-browser matrix; E2E jobs become required checks | qa-engineer |
| 9 | Firefox/localhost IPv4/IPv6 flake makes E2E unreliable in CI | tech | M | L | `retries: 1`, capped workers; if it recurs, `--host 127.0.0.1` for the CI `webServer` only | qa-engineer, devops-mlops |
| 10 | Two tabs open: one tab's change replaces the other's state (R4) | tech | M | L | `storage` event sync through the same validator (C-4 tested); remaining edge: unsaved in-memory tasks in a `save-too-large` tab can be replaced | ux-frontend |
| 11 | Corrupt or future-schema data crashes the app or is overwritten (R3, T4) | tech | L | H | One validator, caps, versioned envelope, single backup key, C-3 E2E with malicious fixtures | ux-frontend, qa-engineer |
| 12 | Storage quota exceeded, storage disabled or list too large -> saves fail (R8, T9, F-3) | tech | L | M | `save()` never throws, refuses oversize payloads, in-memory state kept, banner; 200-char limit | ux-frontend |
| 13 | Plaintext tasks readable via browser profile or a malicious extension (T6, RR-1) | security | M | L | Accepted at Gate 1; notice tells users not to store passwords or secrets | zaian (accepted) |
| 14 | Lint gaps for some sinks (F-2 residual) | security | L | L | CSP blocks them at runtime; CodeQL covers computed keys and string timers; optional lint additions | ux-frontend |
| 15 | Accessibility issues axe cannot detect (no manual screen-reader pass; real Safari and devices untested) | compliance | M | L | Keyboard-only E2E, axe in all states; manual VoiceOver/NVDA pass and real-Safari smoke test in v1 | qa-engineer, ux-frontend |
| 16 | Scope creep (sync, AI, mobile) pushes the design up the ladder early (R6) | timeline | H | M | PRD Out list; any backend, AI or native work needs a new ADR, a new threat model and zaian's approval | Director |
| 17 | Vendor dependency on Cloudflare Pages (plan or UI changes, outage, permanent public project name) | vendor | L | L | Static files are portable (GitHub Pages with a dedicated custom domain is the documented fallback, SR-8); pick the project name deliberately | devops-mlops, zaian |
| 18 | Preview deployments of PR branches are public (unlisted) | security | L | L | Repo has no secrets and the build holds none; previews carry the same headers (checked on one preview URL) | devops-mlops |
| 19 | Dependency upgrade churn (TypeScript held at 6.0.3 by typescript-eslint peer range; Dependabot PRs may fail) | tech | M | L | Grouped weekly Dependabot PRs gated by CI; upgrade TypeScript when typescript-eslint supports 6.1+ | ux-frontend, devops-mlops |
| 20 | gitleaks-action needs a license if the repo moves to an organisation | cost | L | L | Free for personal repos; switch to the Gitleaks CLI binary if moved | qa-engineer |
| 21 | Custom domain added later expires or is taken over (SR-15) | security | L | M | Not planned; if added: auto-renew, registrar lock, remove DNS records on retirement | devops-mlops |
| 22 | Edit commits on blur, so a click on another button during edit can be swallowed | tech | M | L | By design, documented; revisit in v1 UX polish | ux-frontend |
| 23 | GitHub Pages shared origin `zaian1st.github.io`: any future Pages site of zaian's could read this app's localStorage (SR-8 deviation) | security | L | M | Demo only; zaian has no other Pages sites; none to be published while live; taken down by 2026-12-09 | zaian (accepted 2026-12-02, expires 2026-12-09) |
| 24 | GitHub Pages cannot set headers: no `frame-ancestors` (clickjacking, RR-2), HSTS, COOP, Permissions-Policy; CSP only via `<meta>` | security | L | L | Demo only; app has no secrets or accounts; footer notice; taken down by 2026-12-09; Cloudflare `_headers` kept for any later move | zaian (accepted 2026-12-02, expires 2026-12-09) |

## 11. Cost estimate

| Item | Launch | 10x usage |
|---|---|---|
| Cloudflare Pages free plan (hosting, CDN, TLS, previews; 500 builds/month) | $0 | $0 |
| `*.pages.dev` subdomain | $0 | $0 |
| GitHub public repo, Actions, Dependabot, secret scanning, CodeQL | $0 | $0 |
| Backend, database, auth, AI | $0 (none) | $0 (none) |
| Optional custom domain (not planned) | about $10/year | same |
| **Total** | **$0/month** | **$0/month** |

All compute and storage run on the user's device, so usage growth does not raise cost. The first cost step is v2 sync (about $10-25/month).

## 12. Open decisions for zaian

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Sign off this Final System Design | Approve / Approve with changes / Reject | **Approve.** All MVP gates are green locally and no High/Critical findings are open. |
| D2 | First commit and push to the public repo `zaian1st/todo-app` | (a) zaian creates the repo, Director makes one initial commit on `main` and zaian pushes; (b) zaian commits and pushes; (c) hold | **(a).** The security verdict is "safe to publish"; `dist/`, `node_modules/`, `test-results/` are gitignored. |
| D3 | GitHub settings right after the first push | (a) enable all now: secret scanning, push protection, Dependabot alerts/updates, branch protection on `main` (PR required, required checks, no force push), Actions read-only, fork-PR approval; (b) later | **(a), within minutes of the push.** It closes risk #2 and F-6; add the 6 required checks after they have run once. |
| D4 | Production deploy to Cloudflare Pages | (a) deploy after the first CI run is fully green, then C-6/C-7 live checks; (b) local-only for now | **(a).** $0, rollback in about 1 minute, and the PRD success metric (one week of real use) needs a hosted copy. |
| D5 | Pages project name (public and permanent, becomes `<name>.pages.dev`) | e.g. `zaian-todo`, or a neutral name | **A neutral name you are happy to keep;** it cannot be renamed later. |
| D6 | PR preview deployments | Enabled (unlisted public URLs) / Disabled | **Enabled.** No secrets in the build; previews let you check changes before `main`. |
| D7 | F-2 Info residual (lint gaps) | (a) accept, fix opportunistically in v1; (b) fix before first push | **(a).** CSP and CodeQL already cover these forms; it does not block publishing. |
| D8 | Firefox/WebKit re-run after round-2 fixes | (a) let the first CI run be the re-run; (b) re-run locally before pushing | **(a).** The round-2 changes are lint, CI and storage-cap code already covered by unit tests; CI runs the full matrix anyway. |
| D9 | First v1 item | Export/import JSON / dark mode / reorder / due dates | **Export/import JSON.** It is the main mitigation for the top risk (data loss) and must reuse the SR-6 validator. |

---

**Sign-off**

| Role | Name | Decision | Date |
|---|---|---|---|
| Approver | zaian | ☐ Approved ☐ Approved with changes ☐ Rejected | |

---

## Gate 2 sign-off

**Signed off by zaian on 2026-12-02.** D1 is approved. The remaining steps follow the recommendations in D2–D9. Production deploy (D4) still needs zaian's explicit OK once the first CI run is green.
