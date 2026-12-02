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
