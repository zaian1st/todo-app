# To-Do App

A small, zero-friction to-do app. Vanilla TypeScript, Vite, no runtime dependencies, no server, no account, no tracking. Tasks are stored in your browser's `localStorage`.

## Data-loss notice

Tasks live only in this browser on this device. They are **not** encrypted and **not** backed up. Clearing site data, using private/incognito mode, switching browser or device, or a browser storage reset will erase them. Anyone with access to your browser profile can read them. Do not store secrets or sensitive information here.

## Requirements

- Node.js 20.19 or newer (CI uses Node 22)
- npm

## Run locally

```sh
npm ci
npm run dev
```

Open the address printed in the terminal (localhost only; the dev server is intentionally not exposed to the network).

## Test

```sh
npm run lint             # ESLint (includes unsafe-DOM-sink bans)
npm run typecheck        # TypeScript
npm test                 # unit tests (Vitest)
npx playwright install   # first time only: browsers for E2E
npm run test:e2e         # E2E + accessibility (Playwright, runs against the production build)
```

## Build

```sh
npm run build
```

Output goes to `dist/`. `public/_headers` is copied into `dist/` (security and cache headers for Cloudflare Pages). Preview the build with `npm run preview`.

## Deploy

Hosted on Cloudflare Pages (static, free) through the Cloudflare Git integration: every push to `main` builds and deploys. Settings: build command `npm run build`, output directory `dist`, env var `NODE_VERSION=22`. Step-by-step instructions, rollback, repository settings and post-deploy header checks are in [docs/05-deploy-plan.md](docs/05-deploy-plan.md).

### Live demo

A 1-week demo is hosted on GitHub Pages at https://zaian1st.github.io/todo-app/ (2026-12-02 to 2026-12-09, then taken down). It deploys from `main` through `.github/workflows/deploy-pages.yml` after CI passes, built with `vite build --base=/todo-app/`. Details and takedown steps: [docs/05-deploy-plan.md](docs/05-deploy-plan.md) section 9.

## Documentation

- [docs/01-prd.md](docs/01-prd.md) product requirements
- [docs/02-system-design.md](docs/02-system-design.md) system design
- [docs/03-threat-model.md](docs/03-threat-model.md) threat model
- [docs/04-security-review.md](docs/04-security-review.md) security review
