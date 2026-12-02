# Handoff

**From:** devops-mlops (Jeff)  →  **To:** Director / zaian; security-engineer (Ali Baba)
**Task:** Prepare Cloudflare Pages deploy for the to-do app (no deploy, nothing pushed)
**Status:** done

## What I did
- Added `public/_headers`: CSP (identical to the build CSP plus `frame-ancestors 'none'`), nosniff, Referrer-Policy no-referrer, Permissions-Policy, HSTS (1 year), COOP same-origin; Cache-Control no-cache on `/` and `/index.html`, immutable 1 year on `/assets/*`, 1 day on the favicon. Confirmed `npm run build` copies it to `dist/_headers` (byte-identical).
- Extended `.gitignore` (F-4): `.env`, `.env.*`, `.dev.vars`, `.wrangler/`, `coverage/`, `*.pem`, `*.key` (`playwright-report` was already there).
- Added `.github/dependabot.yml` (npm and github-actions, weekly, grouped).
- Wrote `README.md` (relative paths only) and `docs/05-deploy-plan.md` (Cloudflare Git integration steps, rollback, $0 cost, GitHub repo settings, curl header checks, watch items).

## Files / links
- `public/_headers`, `.gitignore`, `.github/dependabot.yml`, `README.md`, `docs/05-deploy-plan.md`, `docs/handoff-devops.md`

## Decisions made (and why)
- Cache-Control only on specific paths, not `/*`: Cloudflare concatenates same-named headers from multiple matching rules.
- HSTS without `includeSubDomains`/`preload`: `*.pages.dev` is not ours to preload.
- `NODE_VERSION=22` env var because the Pages default Node may fail `engines >=20.19`.
- Cloudflare Git integration with repo access limited to `todo-app`; no token in GitHub (SR-14 stays N/A).

## Open questions / risks for the next agent
- Headers are untested on a live host; Ali Baba verifies C-6/C-7/SR-8/9/10 after zaian approves the first deploy.
- `_headers` CSP and `vite.config.ts` CSP must be kept in sync manually.
- F-6 `npm ci --ignore-scripts` needs a ci.yml change (not mine to edit now); QA owns Gitleaks/Semgrep (F-1).
- QA Firefox/localhost flake: watch the first CI runs on Linux.
- Not done (by instruction): no commit, no push, no Cloudflare project, no GitHub settings changed.

## Definition of done for the next step
- zaian creates the public repo, pushes, enables the settings in `docs/05-deploy-plan.md` section 5, gives explicit OK, then connects Cloudflare Pages per section 3; Ali Baba runs the section 6 checks.

## Round 3: GitHub Pages
[status: done]
- Decision: zaian chose GitHub Pages (https://zaian1st.github.io/todo-app/) as a 1-week demo, live 2026-12-02, takedown by 2026-12-09. Accepted risks: shared origin (SR-8 deviation) and no response headers (RR-2); recorded as risk register #23 and #24 and RR-5.
- Added `.github/workflows/deploy-pages.yml`: `workflow_run` on "todo-app CI" (completed, success, push, branch main) plus `workflow_dispatch`; checks out the CI-validated `head_sha`; `permissions: {}` at top, `contents: read` on build, `pages: write` + `id-token: write` on deploy only; environment `github-pages`; concurrency group `pages`; `npm ci --ignore-scripts`. Actions pinned by SHA, verified with `git ls-remote`: configure-pages v5.0.0, upload-pages-artifact v4.0.0, deploy-pages v4.0.5; checkout and setup-node reuse the CI pins.
- Base path: `npx vite build --base=/todo-app/` in the workflow only; `vite.config.ts` untouched, so dev, preview, `npm run build` and E2E stay at `/`.
- Verified locally: Pages build has /todo-app/ asset and favicon paths and the CSP meta; plain build has none; lint, unit tests (53) and build pass. E2E not re-run (unchanged config).
- Not done (by instruction): no push, PR, repo settings or deploy. Coordinator must set Settings > Pages > Source = GitHub Actions, and the first deploy runs only after the PR merges and CI passes on main. Note: workflow_run workflows run from the default branch, so the workflow cannot be tested before merge.
- Takedown: see `docs/05-deploy-plan.md` section 9.
