# 05 - Deploy Plan: Cloudflare Pages (Git integration)

| Field | Value |
|---|---|
| Owner | Jeff (DevOps) |
| Approver | zaian |
| Status | Prepared. Nothing deployed, no cloud resources created, nothing pushed. |
| Date | 2026-12-02 |

## 1. Summary

Static site, hosted on Cloudflare Pages at `https://<project>.pages.dev` (own origin, satisfies SR-8). Cloudflare's GitHub app builds on each push; no deploy token or Cloudflare secret is stored in GitHub (SR-14). Security headers come from `public/_headers` (SR-9), copied to `dist/` by the build. Cost: **$0/month** (Pages free plan: 500 builds/month, unlimited static requests and bandwidth; no card needed).

```
GitHub (public repo, main) --webhook--> Cloudflare Pages build (npm run build) --> dist/ --> <project>.pages.dev (CDN, HTTPS)
PR branches ------------------------------------------------------------------> preview <hash>.<project>.pages.dev
```

## 2. Prerequisites (zaian does these; I cannot)

1. Create the public repo `zaian1st/todo-app` on GitHub and push `main`.
2. Wait for the first CI run to go green.
3. A free Cloudflare account (email sign-up; no payment method required).

## 3. Cloudflare Pages setup, click by click

1. Log in at dash.cloudflare.com. Left menu: **Workers & Pages**.
2. Click **Create application**, choose the **Pages** tab, then **Connect to Git** (import an existing Git repository). UI labels move occasionally; the path is Workers & Pages > Create > Pages > Connect to Git.
3. Click **Connect GitHub** and authorize the **Cloudflare Workers & Pages** GitHub app. For repository access choose **Only select repositories** and select only `zaian1st/todo-app`. Do not grant all repositories.
4. Select `zaian1st/todo-app`, click **Begin setup**.
5. Set:
   - Project name: a unique name, e.g. `zaian-todo`. This becomes `zaian-todo.pages.dev`, is public, and cannot be changed later.
   - Production branch: `main`
   - Framework preset: `None` (if Vite is chosen, verify the two fields below)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory (advanced): leave empty
   - Environment variables (set for both Production and Preview): `NODE_VERSION` = `22` (build needs Node 20.19 or newer; the Pages default may be older). Dependencies install from the lockfile automatically. No other variables or secrets are needed.
6. Click **Save and Deploy**. This is the first production deploy: **only after zaian's explicit OK** (Gate 1). When the build log shows success the site is live at `https://<project>.pages.dev`.
7. Project > **Settings** > **Builds & deployments**:
   - Confirm production branch is `main`.
   - Preview deployments: **Enabled**, for all non-production branches (PR previews). The repo is public and the build holds no secrets, so this is acceptable; preview URLs are unlisted, not private.
   - Optional: build watch paths that exclude `docs/**` and `*.md` to save build minutes.
8. **Custom domains**: nothing to do. If one is added later, apply SR-15 (auto-renew, registrar lock, remove DNS records when retired).
9. Do **not** enable Cloudflare Web Analytics: it injects a beacon script, which breaks the CSP and SR-10.

## 4. Rollback

- Fast (about 1 minute, no rebuild): project > **Deployments** > pick the last known-good Production deployment > **...** > **Rollback to this deployment**.
- Source: `git revert <bad-commit>` on `main` and push; Cloudflare rebuilds and deploys.
- Take the site down (last resort): delete the Pages project (frees the `pages.dev` name).
- User data cannot be restored by rollback; it lives only in each user's browser. The real release risk is a change to the storage format, so keep `version: 1` handling intact.

## 5. Recommended GitHub settings (zaian, after creating the repo)

On `github.com/zaian1st/todo-app`:

1. **Settings > Code security**: enable Dependency graph, **Dependabot alerts**, Dependabot security updates, **Secret scanning** and **Push protection** (all free on public repos). Optionally Private vulnerability reporting.
2. **Settings > Branches** (ruleset or protection rule for `main`):
   - Require a pull request before merging.
   - Require status checks to pass, selecting the CI jobs after they have run once (`lint, unit, build`, `e2e (chromium)`, `e2e (firefox)`, `e2e (webkit)`, `gitleaks`, `codeql (javascript-typescript)`). Require branches to be up to date.
   - Block force pushes and deletions.
3. **Settings > Actions > General**: workflow permissions = read repository contents only; leave "allow Actions to create and approve pull requests" off; require approval for fork PRs from first-time contributors.
4. **Dependabot**: no setup beyond `.github/dependabot.yml` (already in the repo: npm and github-actions, weekly, grouped).
5. **Settings > GitHub Apps** (installed apps): confirm the Cloudflare app is limited to `todo-app`.
6. No Cloudflare token is stored in GitHub; none is needed with Git integration.

## 6. Post-deploy checks (for Ali Baba; passive GET only)

```sh
URL=https://<project>.pages.dev

# C-6: security headers on the HTML document
curl -sSI "$URL/" | grep -iE '^(HTTP|content-security-policy|x-content-type-options|referrer-policy|permissions-policy|strict-transport-security|cross-origin-opener-policy|cache-control)'
# Expect:
#  content-security-policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'
#  x-content-type-options: nosniff
#  referrer-policy: no-referrer
#  permissions-policy: camera=(), microphone=(), geolocation=()
#  strict-transport-security: max-age=31536000
#  cross-origin-opener-policy: same-origin
#  cache-control: no-cache   (public, max-age=0, must-revalidate is also acceptable)

# Hashed assets are immutable (take real names from the HTML)
curl -s "$URL/" | grep -oE '/assets/[^"]+'
curl -sSI "$URL/assets/<name>.js" | grep -iE '^(cache-control|content-type|content-security-policy)'
# Expect: cache-control: public, max-age=31536000, immutable ; content-type: text/javascript (or application/javascript)

# Header CSP equals meta CSP plus frame-ancestors
curl -s "$URL/" | grep -o 'Content-Security-Policy[^>]*'

# C-7 / SR-10: HTTP redirects to HTTPS
curl -sSI "http://<project>.pages.dev/" | grep -iE '^(HTTP|location)'   # expect 301/308 to https

# _headers must not be served as content
curl -sSI "$URL/_headers" | head -1

# TLS
curl -sSvI "$URL/" 2>&1 | grep -iE 'TLSv|subject:|expire'
```

Browser checks: console shows no CSP or Trusted Types violations; add, complete and delete a task; reload and confirm persistence; try framing the site from a local test page and confirm it is blocked; Network tab shows only same-origin requests (C-8). Repeat the header check on one preview URL (`https://<hash>.<project>.pages.dev`) to confirm `_headers` applies there too. Confirm nothing else is served on the origin (SR-8).

## 7. Cost and operations

| Item | Cost |
|---|---|
| Cloudflare Pages free plan (hosting, CDN, TLS, previews) | $0 |
| `*.pages.dev` subdomain | $0 |
| GitHub public repo, Actions, Dependabot, secret scanning | $0 |
| Custom domain (optional, not planned) | about 10 USD/year |

Free-plan limits (500 builds/month, 20,000 files, 25 MiB per file) are far above what this app needs. Cloudflare emails build failures. An optional free external uptime check can ping the site (third-party service outside the app, no SR-10 impact). No backup or DR plan is needed for hosting: the Git repo is the whole system; recover by redeploying. User data is client-side only (see the data-loss notice in `README.md`).

## 8. Watch items

- **QA Firefox/localhost flake**: on Windows, `vite preview` with `host: 'localhost'` binds only `[::1]`, and Firefox occasionally resolved `localhost` to IPv4 and got `NS_ERROR_CONNECTION_REFUSED`. Mitigated by `retries: 1` and capped workers. Linux runners may behave differently; watch the first CI runs. If it recurs, set the preview host explicitly for CI only (for example `--host 127.0.0.1` in the Playwright `webServer` command when `CI` is set) without changing SR-18 locally. Not a security issue.
- Keep `public/_headers` CSP identical to the CSP in `vite.config.ts` (apart from `frame-ancestors`); update both in the same commit.
- `_headers` sets Cache-Control only on specific paths. Cloudflare joins same-named headers from multiple matching rules, so do not add Cache-Control to `/*`.
- Keep `NODE_VERSION` set explicitly.
- F-1: `gitleaks` and `codeql (javascript-typescript)` are in CI; add them to the required checks. F-6: `npm ci --ignore-scripts` is already used in CI.

## 9. GitHub Pages (1-week demo, 2026-12-02 to 2026-12-09)

Decision (zaian, 2026-12-02): host the demo at https://zaian1st.github.io/todo-app/ instead of Cloudflare Pages. It is live from 2026-12-02 and must be taken down by **2026-12-09**. Sections 2-4 and 6 (Cloudflare) do not apply to this demo; `public/_headers` stays in the repo (GitHub Pages ignores it) for a future Cloudflare move.

How it deploys
- Workflow `.github/workflows/deploy-pages.yml`. It runs only after the `todo-app CI` workflow completes successfully for a push to `main` (`workflow_run`), and builds that exact commit (`head_sha`). A manual redeploy is available through `workflow_dispatch` (main only).
- Build: `npm ci --ignore-scripts`, then `npx vite build --base=/todo-app/`. The base path is passed only here, so `npm run dev`, `npm run preview`, `npm run build` and the Playwright E2E tests still serve at `/`.
- Permissions: top-level `permissions: {}`; `contents: read` on the build job; `pages: write` and `id-token: write` on the deploy job only; environment `github-pages`; all actions pinned by full commit SHA.
- One-time setting (zaian/coordinator): Settings > Pages > Source = "GitHub Actions".

Take down (by 2026-12-09)
1. Unpublish the site: `gh api -X DELETE repos/zaian1st/todo-app/pages` (or Settings > Pages > Unpublish site).
2. Disable the workflow so it cannot republish: `gh workflow disable "Deploy to GitHub Pages"` (or delete `.github/workflows/deploy-pages.yml` through a PR).
3. Verify: https://zaian1st.github.io/todo-app/ returns 404.
Visitors' tasks live in their own browsers (localStorage) and are unaffected by takedown.

Accepted risks (owner zaian, accepted 2026-12-02, expiry 2026-12-09; see risk register #23 and #24 in `docs/FINAL-SYSTEM-DESIGN.md`)
- Shared origin `zaian1st.github.io` (SR-8 deviation): any other Pages site under this account could read this app's localStorage. zaian has no other Pages sites today; do not publish one while the demo is live.
- GitHub Pages cannot set response headers: no `frame-ancestors` (clickjacking, RR-2), HSTS, COOP or Permissions-Policy. The CSP applies only through the build's `<meta>` tag.

Post-deploy checks: GET the URL, confirm the HTML has the CSP `<meta>` and asset paths start with `/todo-app/`, and that the page loads and saves a task.
