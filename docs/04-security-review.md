# 04 - Security Review (T7): Small To-Do App

| Field | Value |
|---|---|
| Owner | Ali Baba (Security Engineer) |
| Approver | zaian |
| Date | 2026-12-02 |
| Scope | Working tree of this repo (nothing committed, nothing deployed), checked against `docs/03-threat-model.md` SR-1..SR-18 and C-1..C-12 |
| Method | Static code and config review, local secret, dependency and lint checks, local `npm test` / `npm run lint`. No active tests against any hosted system (none exists). |
| Verdict | **Safe to publish to a public repo: yes.** No High or Critical findings. 1 Medium, 3 Low, 2 Info. |

## 1. Summary

The app follows the threat model closely. It has no unsafe DOM sinks, all text goes through `textContent`/`setAttribute('aria-label')`, and the production build carries the exact SR-3 CSP with Trusted Types. Stored data goes through one allowlist validator, used both on load and for the `storage` event. The app has zero runtime dependencies and a clean, signature-verified lockfile, and the CI actions are SHA-pinned (verified against upstream tags). The open items are:

- missing CI security scanners (SR-12),
- lint rules that are easy to bypass (SR-4 is defence in depth only),
- a write path that can save data the read path then rejects (availability),
- small publishing hygiene items.

Hosting items (SR-8/9/10/15, C-6/C-7) wait on devops-mlops and a deployment.

Local gates on 2026-12-02 (Windows, Node 22.19.0, npm 11.6.2):

| Gate | Result |
|---|---|
| `npm test` (Vitest) | 49/49 passed, 3 files |
| `npm run lint` | clean (exit 0) |
| `npm audit --audit-level=low` | 0 vulnerabilities |
| `npm audit signatures` | 162 packages have verified registry signatures, 68 have verified attestations |
| `npm ls --all` | consistent with lockfile |
| Secret scan (30 files that `git add -A` would stage) | no secrets (see section 3) |

E2E (141/141, 3 browsers) was not re-run here. It is taken from `docs/handoff-qa.md`, and the specs were reviewed for C-2/3/4/5/8/9 coverage.

## 2. Requirement and check status

### Security requirements

| ID | Status | Evidence / note |
|---|---|---|
| SR-1 | Pass | `render.ts` builds DOM with `createElement`, `textContent`, `input.value`, `setAttribute('aria-label')` and `dataset` only. Grep of `src/` for all SR-1 sinks: zero hits. Ids never go into CSS selectors (`findFocusable` compares `dataset` values in JS). |
| SR-2 | Pass | No `eval`, `Function`, or timers anywhere in `src/`. |
| SR-3 | Pass | `dist/index.html` meta CSP is byte-exact to SR-3 (injected at build only, `vite.config.ts`). No inline script/style in the build; `modulePreload.polyfill: false`, `assetsInlineLimit: 0`. No external `url()`, `@import` or http(s) refs in source. |
| SR-4 | Pass, with finding F-2 | Lint rules are active and fail on the literal sinks. Several bypass forms are not caught (F-2). |
| SR-5 | Pass, with finding F-3 | `parseStoredPayload`: version must be exactly 1, at most 5,000 tasks, payload at most 1,048,576 chars, id 1..64, text trimmed/cut to 200, boolean `completed`, finite `createdAt`, duplicates dropped. The write path does not enforce the same caps (F-3). |
| SR-6 | Pass | `toTask` destructures four fields into a fresh object; nothing is merged or spread from parsed data. The same validator is used for `load()` and `storage` events. E2E covers `__proto__`/`constructor` payloads. |
| SR-7 | Pass | `backupCorrupt` deletes older `todo-app:v1:corrupt-*` keys, writes one backup inside try/catch, and the backup is never rendered. |
| SR-8 | Pending (devops-mlops) | Gate 1 chose Cloudflare Pages `*.pages.dev`. Verify once deployed (C-7). |
| SR-9 | Pending (devops-mlops) | No `_headers` file yet (`frame-ancestors`, nosniff, Referrer-Policy, Permissions-Policy, HSTS). |
| SR-10 | Pass (code) / Pending (host) | No third-party resources at runtime. HTTPS redirect to be checked on the host. |
| SR-11 | Pass | All 10 devDependencies exact-pinned; `.npmrc save-exact=true`; no `dependencies` key; lockfile v3, all 188 entries resolved from `registry.npmjs.org` with sha512 integrity; CI uses `npm ci`. |
| SR-12 | **Fail** (F-1) | `npm audit --audit-level=high` is in CI. Gitleaks, Semgrep/CodeQL and Dependabot are missing. |
| SR-13 | Pass | All 3 actions pinned by full SHA (checkout v7.0.1, setup-node v7.2.0 and upload-artifact v7.0.2 all match upstream tags via `git ls-remote`); workflow-level `permissions: contents: read`; `persist-credentials: false`; no `pull_request_target`; no deploy job. |
| SR-14 | N/A | No deploy from Actions, no token. Cloudflare Git integration preferred (Gate 1). Re-check if an Actions deploy is added. |
| SR-15 | N/A / Pending | No custom domain yet. |
| SR-16 | Pass | Footer text includes the exact notice. |
| SR-17 | Pass, with finding F-2 | Zero network APIs in `src/`. CSP `default-src 'self'` backstops. Lint misses `window.fetch` / `globalThis.fetch` (F-2). |
| SR-18 | Pass | `server.host` and `preview.host` are `'localhost'`; no `--host` in scripts; Vite 8.4.1 with 0 audit findings. |

### Checks

| ID | Status | Evidence / note |
|---|---|---|
| C-1 | Pass (with F-2) | Zero sink hits in `src/`; lint fails CI on literal sinks. |
| C-2 | Pass | `security-a11y.spec.ts` covers 4 payloads via add/edit/reload, no dialog, no CSP/TT console errors, literal aria-labels (QA: passes in 3 browsers). |
| C-3 | Pass | `resilience.spec.ts`: invalid JSON, wrong shape, version 2 or string, 10,000 items, over 1 MB, prototype pollution, single backup. |
| C-4 | Pass | Cross-tab valid change, malicious payloads ignored, `clear()` propagates. |
| C-5 | Pass (meta) / Pending (`_headers`) | Exact CSP string asserted in E2E and confirmed in `dist/index.html`. |
| C-6 | Pending (devops-mlops) | Needs hosted URL. |
| C-7 | Pending (devops-mlops) | Needs hosted URL. |
| C-8 | Pass | E2E asserts only same-origin static requests during the full flow. |
| C-9 | Pass | E2E stubs `setItem` (QuotaExceededError) and the `localStorage` getter (SecurityError). |
| C-10 | Pass (with F-1) | `npm audit` 0, no runtime deps, secret scan clean. There is no git history yet; Gitleaks was not run (not installed; image not pulled). Add it to CI per F-1 so history is scanned from the first push. |
| C-11 | Pass | See SR-13. |
| C-12 | Pass | See SR-18. |

## 3. Secret scan

- **Tooling:** Gitleaks/Semgrep are not installed locally, and no scanner image is cached. Downloading one was not authorized, so a regex scan modeled on Gitleaks default rules was used. It looked for: AWS, GitHub, GitLab, Slack, Stripe, Google, OpenAI/Anthropic and npm tokens; private keys; JWTs; Cloudflare tokens; generic `password/secret/token/api_key = "..."`; credentials in URLs; `_authToken` in `.npmrc`; emails; IPs; local user paths; and quoted strings with Shannon entropy above 4.3.
- **Coverage:** exactly the 30 files that `git add -A --dry-run` would stage. `node_modules`, `dist`, `test-results` and `playwright-report` are gitignored.
- **Result:** no tokens, keys, credentials or email addresses. The only hits are:
  - 2 entropy hits, which are package names in `package-lock.json` (false positives),
  - `127.0.0.1` in a comment and in a handoff (harmless),
  - 9 occurrences of the local path `C:\Users\<windows-user>\todo-app\` in `docs/` (F-5).
- **Verdict:** safe to publish. F-5 is optional hygiene, not a blocker.

## 4. Findings

CVSS 3.1 base scores are given where a vulnerability applies. Control gaps and hygiene items are rated by judgment. Deadlines are proposals for zaian.

### F-1 (Medium) SR-12 security scanners and Dependabot missing from CI
- **Owner:** qa-engineer (CI steps); devops-mlops (Dependabot config, branch protection)
- **CVSS:** n/a (control gap). Rated Medium because the repo will be public and accept PRs. Nothing would catch a committed secret or a new unsafe sink pattern that slips past lint.
- **Proof:** `.github/workflows/ci.yml` has only `npm audit`. There is no Gitleaks step, no Semgrep/CodeQL step and no `.github/dependabot.yml`.
- **Fix:**
  - Add a `secrets` job: `gitleaks/gitleaks-action` pinned by SHA, `fetch-depth: 0` on checkout, `permissions: contents: read`. Note: gitleaks-action needs a license for organisation repos only; it is free for personal repos. The alternative is the Gitleaks CLI binary verified by checksum.
  - Add a SAST job: either Semgrep (`semgrep ci` or `semgrep scan --config p/javascript --config p/typescript --error` in the SHA-pinned `semgrep/semgrep` container), or CodeQL (`github/codeql-action/init` + `analyze`, SHA-pinned, `languages: javascript-typescript`). CodeQL needs job-level `security-events: write`, granted only to that job.
  - Add `.github/dependabot.yml` for `npm` and `github-actions` (weekly). Dependabot keeps the SHA pins and tag comments current.
- **Deadline:** before the repo is made public, or within 1 week of the first push.

### F-2 (Low) Lint sink and network bans are easy to bypass
- **Owner:** ux-frontend (`eslint.config.js`)
- **CVSS:** n/a (defence-in-depth gap; no exploitable code exists today). The CSP plus Trusted Types are the runtime backstop in Chromium; Firefox and Safari have CSP but no Trusted Types.
- **Proof:** a temporary probe file (deleted afterwards) containing the patterns below passed `eslint` with no sink or network errors:
  - `window.fetch(...)` and `globalThis.fetch(...)`
  - `a.href = t`
  - `el.setAttributeNS(null, 'onclick', t)`
  - `a.setAttribute(attrVar, t)` (non-literal name)
  - `el.style.cssText = t`
  - `setTimeout(stringVar)` (base `no-implied-eval` only flags literals)
  - `new Worker(t)`
  - `el['innerHTML' as 'id'] = t` (computed key)
- **Fix:**
  - Use type-aware `@typescript-eslint/no-implied-eval` in place of the base rule.
  - Add `no-restricted-properties` entries for `window.fetch`, `globalThis.fetch`, `self.fetch` and `setAttributeNS`.
  - Add `no-restricted-syntax` selectors:
    - `AssignmentExpression[left.property.name=/^(href|src|srcdoc|action|formAction|cssText)$/]`
    - `NewExpression[callee.name=/^(Worker|SharedWorker)$/]`
    - `CallExpression[callee.property.name='setAttribute'][arguments.0.type!='Literal']`
  - Rely on Semgrep (F-1) for computed-key forms.
- **Deadline:** 2 weeks.

### F-3 (Low) Write path does not enforce SR-5 caps, so valid user data can be reset on the next load
- **Owner:** ux-frontend (`src/store.ts`, `src/storage.ts`)
- **CVSS 3.1:** 2.5 `AV:L/AC:H/PR:N/UI:R/S:U/C:N/I:N/A:L` (availability of A3; self-inflicted, needs a very large list)
- **Proof:** `store.add()` has no task-count limit and `save()` has no size check. Saved JSON sizes measured locally:
  - about 3,500 tasks of 200 plain chars = 1,050,023 chars, over the 1,048,576 cap;
  - about 870+ tasks of 200 chars that JSON escapes to `\uXXXX` (pasted control characters) also exceed it.
  - More than 5,000 tasks of any length exceeds `MAX_TASKS`.

  The save succeeds (quota is about 5 MB). On the next load, `parseStoredPayload` returns `ok: false`, so the list resets to empty with the "could not be read" banner. The backup is kept but cannot be restored in the UI, and another tab silently ignores the update. This conflicts with the PRD's "0 data-loss bugs" goal.
- **Fix:**
  - In `add()`, return `{ ok: false, reason: 'full' }` when `tasks.length >= MAX_TASKS`.
  - In `LocalStorageAdapter.save()`, serialize first. If `json.length > MAX_PAYLOAD_CHARS`, do not write and return `{ ok: false, error: 'save-failed' }`; keep the in-memory state and show the banner.
  - Add unit tests for both cases (5,000th/5,001st add, and a near-1 MB payload of escaped chars).
- **Deadline:** 2 weeks (before v1 import/export, which reuses the validator).

### F-4 (Low) `.gitignore` does not exclude common secret/local files for a public repo
- **Owner:** devops-mlops
- **CVSS:** n/a (preventive)
- **Proof:** `.gitignore` covers `node_modules`, `dist`, logs, `.DS_Store`, `test-results`, `playwright-report` only. The deploy step (SR-14) or local tooling may later create files such as `.env`, `.dev.vars` and `.wrangler/` (Cloudflare), `coverage/`, or `*.pem`/`*.key`.
- **Fix:**
  - Add `.env*` (with `!.env.example`), `.dev.vars`, `.wrangler/`, `coverage/`, `*.pem`, `*.key`, `.vscode/` (or keep only shared settings) and `.idea/`.
  - Optionally add a local pre-commit Gitleaks hook (`gitleaks protect --staged`).
- **Deadline:** before the first commit (2 minutes of work).

### F-5 (Info) Local absolute paths in docs reveal the Windows user folder
- **Owner:** Director (docs owner). The handoffs belong to ux-frontend and qa-engineer.
- **CVSS:** n/a
- **Proof:** 9 occurrences of `C:\Users\<windows-user>\todo-app\...`:
  - `docs/01-prd.md` lines 9 and 146,
  - `docs/02-system-design.md` lines 10, 264 and 265,
  - `docs/handoff-qa.md` lines 32-34 and 55,
  - `docs/handoff-ux-frontend.md` line 15.

  The username is the same as the public GitHub handle prefix, so little is disclosed. Still, the paths are machine-specific and mean nothing to outside readers.
- **Fix:** replace them with repo-relative paths (`./`, `docs/...`, `tests/e2e/`). Optional; it does not block publishing.

### F-6 (Info) Further CI and repo hardening
- **Owner:** devops-mlops
- **Fix (optional):**
  - Use `npm ci --ignore-scripts` in CI. No package in the lockfile declares an install script, so this is safe; it blocks a future malicious `postinstall`.
  - Enable branch protection on `main`: require the CI checks and PR review, block force-push.
  - Turn on GitHub secret scanning and push protection. They are free for public repos.
  - Keep an eye on the Playwright `retries: 1` IPv4/IPv6 note from QA; it is not a security issue.

## 5. Re-test plan

| Finding | Re-test |
|---|---|
| F-1 | First CI run shows Gitleaks (full history) and Semgrep/CodeQL green; `dependabot.yml` present. |
| F-2 | Re-run the probe patterns; each must produce a lint error. |
| F-3 | Unit tests for the `full` reason and the oversize save; manual: payload near the cap is not written, banner shown, reload keeps the last good list. |
| F-4 / F-5 | Re-run the secret/path scan on the staged tree. |
| SR-8/9/10, C-6/C-7 | After a Cloudflare Pages preview deploy that zaian approves: read response headers and check the origin (passive GET only). |

## 6. Risk register additions

| ID | Risk | Residual after fixes | Owner |
|---|---|---|---|
| RR-5 | No secret/SAST scanning until F-1 lands | Low | qa-engineer |
| RR-6 | Large lists silently reset to empty (F-3) | Low | ux-frontend |
| RR-1..RR-4 | From threat model, unchanged | as before | as before |

## 7. Handoff

**From:** security-engineer (Ali Baba)  ->  **To:** Director / zaian; qa-engineer (F-1 CI steps), ux-frontend (F-2, F-3), devops-mlops (F-1 Dependabot, F-4, F-6, SR-8/9/10, C-6/C-7)
**Status:** done
**Blocking first public commit:** nothing. F-4 is recommended before the first commit.

## 8. Re-check (2026-12-02, round 2)

Static/local only, same machine. Nothing deployed, nothing committed.

| Gate | Result |
|---|---|
| `npm run lint` | clean (exit 0) |
| `npm run typecheck` | clean (exit 0) |
| `npm test` (Vitest) | 53/53 passed, 3 files (4 new F-3 tests) |
| `npm run build` | OK; `dist/_headers` present, identical to `public/_headers` |
| `npm audit --audit-level=low` | 0 vulnerabilities |
| Action pins | `gitleaks/gitleaks-action@ff98106e` = tag v2.3.9; `github/codeql-action@915412ff` = tag v4.39.5 (peeled commit), both via `git ls-remote` |
| Secret scan | 36 files from `git add -n .` (incl. README.md, `docs/05-deploy-plan.md`, 3 handoffs, `public/_headers`, `.github/dependabot.yml`): no tokens, keys, credentials, emails or local user paths. Only hits: `127.0.0.1` in comments/notes, the word `_authToken` in this doc, and the approver name / GitHub handle in docs (intended, same as the public repo owner). |

| Finding | Status | Evidence / residual |
|---|---|---|
| F-1 (Medium) | **Fixed** (live confirmation on first CI run) | `ci.yml`: `secrets-scan` job (Gitleaks, `fetch-depth: 0`, `contents: read`), `sast` job (CodeQL `security-extended`, `security-events: write` on that job only), all SHA-pinned; `.github/dependabot.yml` for npm and github-actions, weekly. |
| F-2 (Low) | **Mostly fixed**, residual Info | Probe re-run via `eslint --stdin` (no file written): now caught: `window.fetch`, `globalThis.fetch`, `.href =`, `setAttributeNS(..,'onclick')`, non-literal `setAttribute`, `cssText`, `new Worker`, `srcdoc`, `setAttribute('style')`. Still not caught: `setTimeout(stringVar)` (Identifier is allowed; no type-aware `@typescript-eslint/no-implied-eval`), `img.src =`, `form.action =`, `location.assign()`, `window.open()`, computed keys. All are blocked at runtime by the CSP (no `unsafe-eval`/`unsafe-inline`, `img-src 'self'`, `form-action 'none'`) and CodeQL now covers the computed-key and string-timer forms. Optional: add `src|action|formAction` to the assignment selector. Owner: ux-frontend, no deadline. |
| F-3 (Low) | **Fixed** | `LocalStorageAdapter.save()` refuses `> MAX_TASKS` and serialized `> MAX_PAYLOAD_CHARS` with `save-too-large` and does not write, so the last good list survives a reload. Store keeps memory state and shows a banner; clears on recovery. Unit tests cover 5,000 / 5,001 tasks and an escaped-char payload over 1 MB. |
| F-4 (Low) | **Fixed** | `.gitignore` adds `.env`, `.env.*`, `.dev.vars`, `.wrangler/`, `coverage/`, `*.pem`, `*.key`. `.vscode/`/`.idea/` not added (none exist; optional). |
| F-5 (Info) | **Fixed** | No `C:\Users\...` paths left in any staged file. |
| F-6 (Info) | **Fixed (code) / Open (zaian)** | `npm ci --ignore-scripts` in both jobs. Branch protection, secret scanning and push protection are documented in `docs/05-deploy-plan.md` section 5 for zaian to enable after creating the repo. Doc nit: section 5 still says "secrets and SAST jobs once QA adds them"; the required checks are now named `lint, unit, build`, `gitleaks`, `codeql (javascript-typescript)` and `e2e (chromium/firefox/webkit)` (owner: devops-mlops). |
| SR-9 / C-5 header | **Pass (static)** | `public/_headers` `/*` CSP = the build meta CSP (`vite.config.ts`) directive for directive, plus `frame-ancestors 'none'`. Also nosniff, `Referrer-Policy: no-referrer`, Permissions-Policy, HSTS, COOP. Cache-Control only on specific paths (no duplicate joining). |
| SR-8/10, C-6/C-7 | **Pending** (devops-mlops, after zaian OKs a deploy) | Live header/origin check per `docs/05-deploy-plan.md` section 6, passive GET only. |

**Regressions:** none found. No new sinks, network APIs or dependencies in `src/`; workflow keeps `permissions: contents: read`, `persist-credentials: false`, no `pull_request_target`.

**Verdict:** safe to publish to the public repo: **yes**. Open items: zaian enables GitHub security settings right after the first push (F-6); first CI run must show Gitleaks and CodeQL green (F-1 live confirmation, qa-engineer); post-deploy header check (SR-8/9/10, C-6/C-7).

## 9. Live check (GitHub Pages)

2026-12-02, security-engineer (Ali Baba). Target: `https://zaian1st.github.io/todo-app/` (zaian's own demo), deployed from `main` 244f33a (confirmed with `git ls-remote`) by "Deploy to GitHub Pages". **Passive only:** plain GET/HEAD with curl on the site and its own assets, plus one headless Chromium session (Playwright from the local repo). No scanners, fuzzing, load or attacks.

**Response headers sent by GitHub Pages** (HTML and assets): `strict-transport-security: max-age=31556952`, `cache-control: max-age=600`, `access-control-allow-origin: *`, `content-type` correct per file, plus CDN headers (`server: GitHub.com`, `via: 1.1 varnish`, `x-github-*`, `x-fastly-*`). **Not sent:** `Content-Security-Policy` header (so no `frame-ancestors`), `X-Content-Type-Options`, `Referrer-Policy` header, `Permissions-Policy`, `Cross-Origin-Opener-Policy`. `access-control-allow-origin: *` is the GitHub Pages default and harmless here (public static files, no credentials or user data on the server).

| Check | Result |
|---|---|
| Page | `GET /todo-app/` -> 200 `text/html`. `/todo-app` -> 301 to `/todo-app/`. |
| HTTPS | `http://zaian1st.github.io/todo-app/` -> 301 to `https://...`; HSTS on every HTTPS response. |
| Assets | `/todo-app/assets/index-jeDtmvCS.js`, `/todo-app/assets/index-BFcPva2s.css`, `/todo-app/favicon.svg` -> 200 with correct types. Base path `/todo-app/` correct in `index.html`. |
| Source maps | `*.js.map`, `*.css.map` -> 404; no `sourceMappingURL` in either asset. |
| Unexpected files | `.git/`, `.git/HEAD`, `.git/config`, `package.json`, `package-lock.json`, `vite.config.ts`, `src/main.ts`, `.env`, `README.md`, `docs/`, `.github/workflows/ci.yml`, `assets/` listing -> all 404 (GitHub default 404 page). Only `/todo-app/_headers` -> 200 (`application/octet-stream`, 880 bytes): the Cloudflare headers file copied from `public/`. Harmless (same content as the public repo, no secrets) but has no effect on GitHub Pages (Info, optional: drop it from the Pages artifact). |
| CSP meta | Served `<meta http-equiv="Content-Security-Policy">` is byte-exact to the build CSP in `vite.config.ts` (8 directives incl. `require-trusted-types-for 'script'`), checked in the browser. `<meta name="referrer" content="no-referrer">` present. |
| Third-party content | No `http(s)://` URLs in the JS, no `url()`/`@import` in the CSS. Browser session requested only `https://zaian1st.github.io`. |
| Browser (Chromium) | App renders; adding a task shows it; it persists after reload. No CSP or Trusted Types violations from the app. The only violation/console error was from the test's own deliberate probe (`insertAdjacentHTML` -> `TypeError`, blocked), which proves Trusted Types is enforced. Fresh browser context, nothing left behind. |

**Mapping**

| ID | Result |
|---|---|
| SR-8 / C-7 | **Accepted risk (GitHub Pages).** Path on the shared origin `zaian1st.github.io`, not a dedicated origin. Threat-model RR-5, risk register #23; expires 2026-12-09. |
| SR-9 / C-6 | **Partial; rest accepted risk (GitHub Pages).** Pass: CSP (via meta, exact, Trusted Types enforced), HSTS (host default), referrer policy (via meta), HTTP->HTTPS. Missing, accepted: `frame-ancestors` (cannot be set in meta), nosniff, Permissions-Policy, COOP (risk register #23/#24, threat-model RR-5; RR-2 clickjacking applies for the demo week). |
| SR-10 | **Pass.** HTTPS only with 301 redirect and HSTS; no third-party requests at runtime. |

**New findings:** none above Info. Regressions: none. Re-check C-6/C-7 if the app moves to Cloudflare Pages; confirm the Pages site is taken down by 2026-12-09.
