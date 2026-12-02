# 03 - Threat Model: Small To-Do App

| Field | Value |
|---|---|
| Owner | Ali Baba (Security Engineer) |
| Approver | zaian |
| Status | Ready for review, before build (input to T3-T5, checklist for T7) |
| Date | 2026-12-02 |
| Inputs | `docs/01-prd.md`, `docs/02-system-design.md` |
| Method | Data-flow diagram + STRIDE per element, sized to a static, no-backend app |
| Testing done | None. This is a paper review only (no active testing). |

## 1. Scope and summary

**In scope:** the static page (`index.html` + Vite-built JS/CSS), the `TaskStore` / `StorageAdapter` / `render` / `events` modules, `localStorage` data, the build and CI pipeline (GitHub repo, GitHub Actions, npm dev dependencies), and the optional static host (Cloudflare Pages preferred, GitHub Pages fallback). Local dev run (`npm run dev`) is in scope.

**Out of scope:** the user's OS, browser and browser extensions (we cannot defend against them; noted as accepted risk), v2 sync/backend/accounts (needs its own threat model with the ADR).

**Bottom line:** there is no server, no account, no secret and no network call at runtime, so the attack surface is small. The realistic threats are (1) script injection into the page (XSS via task text or an unsafe DOM sink), (2) other code that shares the page's origin reading or tampering with `localStorage`, and (3) a compromised dependency or CI/deploy step shipping malicious JS. Data loss is the most likely bad outcome, but that is a reliability risk already owned in design R1/R3.

## 2. Assets

| ID | Asset | Why it matters | Sensitivity |
|---|---|---|---|
| A1 | Task list in `localStorage` (`todo-app:v1`) and corrupt backup key | The only user data. Users may type personal notes (names, appointments, sometimes things they should not, like codes). | Low-Medium (personal, not regulated) |
| A2 | Integrity of the shipped JS/CSS/HTML | Whoever controls the code controls A1 and everything the page can do in the user's browser. | High |
| A3 | Availability of the list (no silent loss or corruption) | PRD success metric: 0 data-loss bugs. | Medium |
| A4 | Source repo, CI workflow and any deploy credential (e.g. Cloudflare API token if deploying from Actions) | Path to tamper with A2. | High |
| A5 | Hosting origin / domain | Defines who shares `localStorage` with the app and who users trust. | Medium |

No passwords, payment data, tokens or server-side data exist in MVP.

## 3. Trust boundaries and data flows

```mermaid
flowchart LR
    U["User (keyboard / mouse)"] -->|"TB1: untrusted text input"| UI
    subgraph Origin["Browser origin of the app (TB3 = origin boundary)"]
        UI["events.ts / render.ts"] --> Store["TaskStore (validation)"]
        Store --> Adapter["LocalStorageAdapter (parse + validate)"]
        Adapter <-->|"TB2: stored data is untrusted on read"| LS[("localStorage")]
        Other["Other same-origin pages/tabs<br/>(other projects on a shared host origin,<br/>other app tabs)"] -.->|"storage event / direct write"| LS
    end
    Ext["Browser extensions, other OS users,<br/>physical access"] -.->|"outside our control"| LS
    subgraph Supply["Build and delivery (TB4)"]
        NPM["npm registry (dev deps)"] --> CI["GitHub Actions"]
        Repo["GitHub repo"] --> CI
        CI -->|"deploy credential"| Host["Static host"]
    end
    Host -->|"TB5: HTTPS delivery of code"| UI
```

| Boundary | Crossing | Trust rule |
|---|---|---|
| TB1 | User text -> store | Treat as untrusted text. Never interpreted as HTML, URL or code. |
| TB2 | `localStorage` -> app (load and `storage` event) | Treat as untrusted input every time, even though we wrote it. Validate shape, types, sizes. |
| TB3 | Browser origin | Anything on the same scheme+host+port can read and write A1. Origin choice is a security decision. |
| TB4 | npm / Actions / repo -> build output | Only pinned, audited dev dependencies; least-privilege CI. Nothing from npm ships at runtime. |
| TB5 | Host -> browser | HTTPS only, security headers, no third-party resources. |

## 4. STRIDE threats

Likelihood (L) and Impact (I): Low / Medium / High. Risk = combination, judged for this app.

| ID | STRIDE | Element | Threat | L | I | Risk | Mitigation (requirement ref) |
|---|---|---|---|---|---|---|---|
| T1 | Tampering / EoP | render.ts | **Stored XSS via task text**: text like `<img src=x onerror=...>` rendered through `innerHTML` or a similar sink runs script on every load. | Low (design bans it) | High | **Medium** | SR-1, SR-2, SR-3, SR-4 |
| T2 | Tampering / Info disclosure | localStorage, origin (TB3) | **Shared-origin access**: on a shared origin (e.g. `<user>.github.io/<repo>` where all the user's Pages sites share one origin, or `localhost:5173` reused by other dev projects) other code can read tasks or plant a crafted payload. | Medium (if GitHub Pages path site) / Low (dedicated origin) | Medium | **Medium** | SR-8, SR-5, SR-6 |
| T3 | Tampering | Supply chain (TB4) | **Compromised dev dependency or GitHub Action** (typosquat, hijacked maintainer, unpinned action tag) injects code into the build output or steals the deploy token. | Low | High | **Medium** | SR-11, SR-12, SR-13, SR-14 |
| T4 | Tampering / DoS | LocalStorageAdapter (TB2) | **Malicious or malformed stored data**: huge payload, millions of items, very long strings, wrong types, `__proto__` keys. Could freeze the page, crash render, or pollute object prototypes if parsed objects are merged. | Low | Medium | Low | SR-5, SR-6, SR-7 |
| T5 | Spoofing / Tampering | Host delivery (TB5) | **Code served over HTTP or from a lookalike/expired domain**; MITM injects script. | Low | High | Low | SR-9, SR-10, SR-15 |
| T6 | Info disclosure | localStorage | **Local exposure of task text**: shared computer, other OS user with browser access, browser extensions, disk forensics. Data is plaintext. | Medium | Low-Medium | Low (accepted) | SR-16 (notice). Encryption at rest gives no real gain without a user secret; accepted. |
| T7 | Info disclosure | Runtime | **Data leaking off device** via analytics, error reporters, fonts, CDNs or Referer headers added later. | Low | Medium | Low | SR-3 (CSP `connect-src` falls under `default-src 'self'`), SR-10, SR-17 |
| T8 | Tampering | index.html / framing | **Clickjacking**: page framed by another site to trick deletes. Impact is only loss of own tasks. | Low | Low | Low | SR-9 (`frame-ancestors 'none'` header where the host supports it) |
| T9 | DoS | Store / storage | **Quota exhausted or storage disabled** (private mode, policy) -> saves fail. | Low | Medium | Low | Already in design (`save()` never throws, banner). QA check C-9. |
| T10 | Tampering | Multi-tab (`storage` event) | **Another tab overwrites state**; event payload is processed without validation. | Medium | Low | Low | SR-6 (same validator for events as for load). |
| T11 | Tampering / EoP | Local dev server | **Vite dev server exposed to the LAN** (`--host`) or an unpatched Vite with file-read bugs serves files from the dev machine. | Low | Medium | Low | SR-18 |
| T12 | Repudiation | n/a | Single user, no accounts, no shared state: no repudiation threat in MVP. Revisit in v2. | - | - | n/a | - |

## 5. Security requirements for builders

Must unless marked Should. Owners: ux-frontend (UI/store), devops-mlops (CI/host), qa-engineer (tests).

**Rendering and input (ux-frontend)**
- **SR-1** Set all user-derived text only through `textContent`, `input.value`, or `setAttribute` on non-URL, non-event attributes (`aria-label`, `title`, `data-id`). Never through `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `DOMParser`, `createContextualFragment`, or by building `href`/`src`/`style` values from task data.
- **SR-2** No `eval`, `new Function`, or string arguments to `setTimeout`/`setInterval` anywhere.
- **SR-3** Ship this CSP (production build): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'`. Add `frame-ancestors 'none'` only in the HTTP header (it is ignored in `<meta>`). No `'unsafe-inline'`, no `'unsafe-eval'`, no external origins.
- **SR-4** Enforce SR-1/SR-2 with a lint rule (e.g. `no-restricted-properties` / `no-restricted-syntax` for the sinks above, `no-eval`, `no-implied-eval`) failing CI. Trusted Types in SR-3 is the runtime backstop in Chromium browsers.

**Stored data handling (ux-frontend)**
- **SR-5** Validate on every read: `version === 1`, `tasks` is an array of at most **5,000** items, each item has string `id` (max 64 chars), string `text` (trimmed, 1..200, cut if longer), boolean `completed`, finite number `createdAt`. Reject or drop anything else as design section 4.3 says. Raw payload over **1 MB** counts as corrupt (back up, start empty).
- **SR-6** Build new `Task` objects from the validated fields only (allowlist copy). Never `Object.assign`, deep-merge or spread parsed objects into app state. Use the same validator for `load()`, the `storage` event, and (v1) JSON import.
- **SR-7** The corrupt-backup key is written once per incident, keeps at most one backup (delete older `todo-app:v1:corrupt-*` keys), and its content is never rendered or parsed as HTML. A failed backup write (quota) must not crash the load.

**Origin and hosting (devops-mlops)**
- **SR-8 (changes design)** The hosted app must have its **own origin**: a Cloudflare Pages `*.pages.dev` project subdomain or a dedicated custom (sub)domain. Do **not** host at a path under a shared origin such as `<user>.github.io/<repo>`. If GitHub Pages is used, it needs a dedicated custom domain. Nothing else is deployed on that origin.
- **SR-9** When hosted, send headers (Cloudflare `_headers`): the SR-3 CSP plus `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security: max-age=31536000` (Cloudflare default HTTPS on).
- **SR-10** HTTPS only, HTTP redirected. No third-party scripts, styles, fonts, images, analytics or error reporting at runtime.
- **SR-15** If a custom domain is bought, enable auto-renew and registrar lock; remove DNS records if the site is retired (prevents takeover).

**Build and CI (devops-mlops)**
- **SR-11** Exact-pinned dev dependencies, committed `package-lock.json`, install with `npm ci`. Zero runtime `dependencies` in `package.json` (everything is `devDependencies`).
- **SR-12** CI runs `npm audit --audit-level=high` (fail on high/critical), Gitleaks (secrets), and Semgrep or CodeQL (JS/TS) on every push/PR. Dependabot (or Renovate) enabled for npm and GitHub Actions.
- **SR-13** GitHub Actions: pin third-party actions by full commit SHA; workflow-level `permissions: contents: read` and grant more only to the deploy job; no `pull_request_target`; do not run deploy on PRs from forks.
- **SR-14 (clarifies design)** The design says "no secrets", but deploying to Cloudflare from Actions needs an API token. Prefer Cloudflare Pages' own Git integration (no token in GitHub). If Actions deploy is used: token scoped to **Pages:Edit on this one account/project**, stored as a GitHub **environment** secret with required reviewer (the "manual approval for production" already in design), rotated if exposed.

**Dev environment and privacy**
- **SR-16** Footer notice (already planned) also says: "Saved only in this browser, not encrypted. Do not store passwords or secrets here."
- **SR-17** No `fetch`/`XMLHttpRequest`/`WebSocket`/`navigator.sendBeacon` in app source (Semgrep rule or lint). CSP blocks them too.
- **SR-18** Run `vite` dev/preview on localhost only (no `--host`, no `server.host: true`); keep Vite on a current patched version; `vite preview` is for local checks only, never a production server.

## 6. Checks for the later security review (T7)

| ID | Check | How (static or QA-run, staging/local only) | Pass criteria |
|---|---|---|---|
| C-1 | No unsafe DOM sinks | Grep/Semgrep `src/` for the SR-1/SR-2 sinks; review lint config | Zero hits; lint rule active and fails CI when a sink is added |
| C-2 | XSS payloads stay inert | Playwright: add/edit tasks with `<img src=x onerror=alert(1)>`, `<script>alert(1)</script>`, `"><svg onload=alert(1)>`, `javascript:alert(1)`; reload | Shown as literal text, no dialog, no console CSP violation from app code, `aria-label` shows literal text |
| C-3 | Malicious stored payloads | Playwright: pre-seed `localStorage` with invalid JSON, wrong types, `__proto__`/`constructor` keys, 10,000 items, 1 MB+ string, `version: 2` | App loads, no crash, no prototype change (`({}).polluted === undefined`), correct banner, backup key created, at most one backup |
| C-4 | `storage` event validated | Two-page Playwright test writing a malicious payload from tab 2 | Tab 1 stays functional and renders only valid tasks |
| C-5 | CSP correct and effective | Inspect built `dist/index.html` and `_headers`; load production build and read console | Exact SR-3 policy; no violations from app code; no `'unsafe-*'` |
| C-6 | Security headers (if hosted) | Fetch the hosted URL's response headers (only zaian's own site) | All SR-9 headers present; HTTP redirects to HTTPS; `frame-ancestors 'none'` |
| C-7 | Dedicated origin | Check deployed URL | Own `*.pages.dev` subdomain or dedicated domain, not a path on a shared origin |
| C-8 | No runtime network | Playwright network log during full US-1..US-7 run on the production build | Zero requests after initial load of same-origin static files |
| C-9 | Storage failure handling | Stub `setItem` to throw `QuotaExceededError` / `SecurityError` | No crash, warning banner, in-memory state kept |
| C-10 | Dependencies and secrets | `npm audit`, Gitleaks on full git history, check `dependencies` is empty | No high/critical open; no secrets; no runtime deps |
| C-11 | CI hardening | Review workflow YAML | SHA-pinned actions, minimal `permissions`, no `pull_request_target`, deploy token scoped and in protected environment (or none) |
| C-12 | Dev server binding | Review `vite.config.ts` and npm scripts | No `--host` / `host: true` |

Findings from T7 will be reported with CVSS, proof, impact, fix, owner and deadline, and re-tested after fixes.

## 7. Residual and accepted risks (for the risk register)

| ID | Risk | Residual | Decision needed |
|---|---|---|---|
| RR-1 | Plaintext tasks readable by anyone with access to the browser profile or a malicious extension (T6). | Low | zaian accepts; mitigated only by SR-16 notice. |
| RR-2 | Clickjacking on GitHub Pages fallback, which cannot send `frame-ancestors` (T8). | Low | Accept, or choose Cloudflare Pages (recommended). |
| RR-3 | Data loss from storage eviction/clearing (design R1). | Medium (availability) | Already owned by ux-frontend/Director; export/import in v1 must reuse the SR-6 validator. |
| RR-4 | v2 sync, accounts or AI change this model completely (auth, API, server data, prompt injection). | n/a | New threat model required with ADR-002. |
| RR-5 | GitHub Pages demo (2026-12-02 to 2026-12-09): shared origin `zaian1st.github.io` (any other Pages site of zaian's could read this localStorage, SR-8 deviation) and no response headers (RR-2 now applies: no `frame-ancestors`, HSTS, COOP). | Low | Accepted by zaian 2026-12-02, expires 2026-12-09 (risk register #23, #24). |

## 8. Handoff

**From:** security-engineer (Ali Baba)  ->  **To:** Director / zaian (approve), then ux-frontend and devops-mlops (implement SRs), qa-engineer (automate C-2, C-3, C-4, C-8, C-9)
**Status:** done
**Design changes requested:** SR-8 (dedicated origin; no `<user>.github.io/<repo>` path hosting), SR-3 (add `require-trusted-types-for 'script'` and `img-src 'self'`; CSP injected into the production build only, because Vite dev injects `<style>` tags that `style-src 'self'` would block), SR-14 (deploy credential handling; prefer Cloudflare Git integration), SR-5 (size and count caps on load).
