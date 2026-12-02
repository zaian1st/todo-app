# Handoff

**From:** qa-engineer (Abu Shakk)  →  **To:** Director / security-engineer / devops-mlops
**Task:** QA round 1 for the to-do app: Playwright E2E + axe, GitHub Actions CI, local gate run
**Status:** done

## What I did
- Added Playwright E2E (47 tests per browser) run against the **production build** (`vite build` + `vite preview`, port 4173), on Chromium, Firefox and WebKit (all three installed cleanly).
- Coverage: US-1 to US-6 acceptance criteria; US-5 persistence across reload; corrupt storage recovery (invalid JSON, wrong shape, version 2, version as string, 10,000 items, over 1 MB, backup count = 1, banner, dismiss, app still usable); prototype-pollution payload; over-long stored text cut to 200; C-9 (setItem throws QuotaExceededError, localStorage getter throws SecurityError); C-4 cross-tab sync (valid change, malicious payloads ignored, clear() propagates); C-2 XSS payloads (img onerror, script, svg onload, javascript: URL) via add, edit and reload, with no dialog, console error or CSP violation, and literal aria-labels; C-5 exact CSP string; C-8 no non-same-origin requests during a full flow; US-7 keyboard-only run of every action, focus indicator, 360 px viewport (no horizontal scroll, controls inside viewport, tap), axe WCAG 2.0/2.1 A+AA in empty, populated, completed-filter, edit-mode, banner and mobile states.
- Added `.github/workflows/todo-app-ci.yml`: triggers on `todo-app/**` (and the workflow file), `permissions: contents: read`, `working-directory: todo-app`, actions pinned by commit SHA (checkout v7.0.1, setup-node v7.2.0, upload-artifact v7.0.2; SHAs read from the public repos' tags via `git ls-remote`), `persist-credentials: false`, no `pull_request_target`. Jobs: verify (npm ci, lint, typecheck, unit, build, `npm audit --audit-level=high`) then e2e matrix (chromium, firefox, webkit) with report artifacts.

## Results (local, Windows, Node 22)
| Gate | Result |
|---|---|
| Lint (`eslint .`, includes new tests) | pass |
| Typecheck | pass |
| Unit (Vitest) | 49/49 pass (3 files) |
| Build | pass |
| `npm audit --audit-level=high` | 0 vulnerabilities |
| E2E Chromium | 47/47 pass |
| E2E Firefox | 47/47 pass |
| E2E WebKit | 47/47 pass |
| axe (WCAG A/AA) | 0 violations, all states, desktop and 360 px |
| AI evals | n/a (no AI in this app) |

Total E2E: 141/141 pass, about 1.3 min. Stable across repeat runs (see flake note).

## App bugs found
None. No failures are attributable to app source. (Two failures during authoring were test mistakes, fixed: the CSP regex needed to decode `&#39;` that Vite writes in the meta attribute, and the app autofocuses the input on load, so my first Tab landed on the Add button.)

## Files / links
- `playwright.config.ts`
- `tests/e2e/` (helpers.ts, stories.spec.ts, resilience.spec.ts, security-a11y.spec.ts)
- `.github/workflows/ci.yml`
- `package.json`: new script `test:e2e`; new exact-pinned devDependencies `@playwright/test` 1.65.2, `@axe-core/playwright` 4.14.1 (lockfile updated; audit clean)

## Decisions made (and why)
- E2E targets the production build because the CSP and Trusted Types exist only there (design note from Tom).
- Workers capped (4 local, 2 CI) and `retries: 1`: with 16+ workers or repeated runs Firefox occasionally got `NS_ERROR_CONNECTION_REFUSED`. Cause: `vite preview` with `host: 'localhost'` binds only `[::1]` on this Windows machine (verified: `127.0.0.1` refused, `[::1]` 200), and Firefox sometimes resolves localhost to IPv4. Not an app defect (SR-18 requires localhost binding), but the retry is a mitigation, not a fix; keep an eye on it in CI (Linux may bind differently). If it recurs, devops-mlops can set the preview host explicitly for CI.
- The `javascript:` XSS payload is built at runtime because the app's lint rule `no-script-url` (correctly) bans the literal, and lint covers `tests/`.
- Tests seed storage after first load then reload (not `addInitScript`), so reload tests do not overwrite state.

## Open questions / risks for the next agent
- Not covered: real iOS/Android devices, screen-reader pass (axe is automated only, catches roughly a third of WCAG issues), colour contrast in dark mode (none exists), security response headers (`_headers`, `frame-ancestors`; C-6, C-7 need a hosted URL), Gitleaks/Semgrep (SR-12; devops-mlops to add to CI), Dependabot config.
- WebKit here is Playwright's build, not real Safari.
- Minor UX note from Tom's handoff, untested because it is by design: blur-commit during edit may swallow the first click on another button.
- C-12 (no `--host`) and C-1 (no unsafe sinks) are enforced by lint and config review, not E2E.
- CI workflow is untested on GitHub (nothing committed or pushed); first push may need tweaks (for example Playwright browser deps on the runner).

## Definition of done for the next step
- Security (T7): run C-1, C-6, C-7, C-10, C-11, C-12; add Gitleaks and Semgrep to the workflow if wanted.
- devops-mlops: review `todo-app-ci.yml`, confirm it goes green on first push, add Dependabot, deploy workflow with approval gate if hosting.
- Director: commit `todo-app/` and `.github/` (not committed by QA).

> **Note (coordinator, 2026-12-02):** the app was moved to its own repo at `./` (public GitHub repo `zaian1st/todo-app`). The workflow is now `.github/workflows/ci.yml` at the repo root: no path filters, no `working-directory`.

## Round 2 — CI security scans (F-1, F-6)
- `.github/workflows/ci.yml` now has `secrets-scan` (gitleaks-action v2.3.9, `fetch-depth: 0`, job perms `contents: read` + `pull-requests: read`) and `sast` (CodeQL v4.39.5, `javascript-typescript`, `security-extended`, `security-events: write` on that job only). Both SHAs verified with `git ls-remote` (annotated tag peeled for CodeQL; gitleaks-action v2.3.9 = v2 head). Workflow-level permissions stay `contents: read`; no `pull_request_target`.
- Why gitleaks-action: free for personal-account repos (license is only needed for orgs). If the repo moves to an org, run the gitleaks binary directly instead. No `.gitleaks.toml` needed.
- F-6: both `npm ci` calls are now `npm ci --ignore-scripts`; Playwright browsers still install via the explicit `npx playwright install` step. Verified locally: clean `npm ci --ignore-scripts`, lint, typecheck, 53 unit tests, build all pass.
- Validated with `@action-validator/cli` (exit 0). Not yet run on GitHub: CodeQL needs code scanning available (free on public repos); first push confirms. Consider making `secrets-scan` and `sast` required status checks in branch protection.
