# Contributing

## Prerequisites

- Node.js >= 26 — run `nvm use` to pick up the version pinned in `.nvmrc`.
- npm >= 12. Node 26 bundles npm 11, so run `npm install -g npm@12` once per Node install. Enforced by `devEngines`: on an older Node or npm, npm commands fail with `EBADDEVENGINES`.

## Setup

```bash
nvm use
npm install                  # also installs git hooks via lefthook (the "prepare" script)
cp .env.example .env.local   # edit values if needed; defaults work for local dev
npm run dev                  # http://localhost:3000/api/health
```

## Local dev loop

- `npm run dev` — watch-mode dev server.
- `npm test` — run the test suite once, no coverage (fast, for iterating).
- `npm run test:watch` — Vitest UI/watch mode.

## Before pushing

Run these before pushing. CI only runs lint and build, so typecheck and tests are on you:

```bash
npm run lint         # Biome: lint + format + import order
npm run typecheck    # tsc --noEmit
npm run build        # tsdown, catches bundling issues typecheck alone won't
npm run test:coverage
```

`lefthook` runs `biome check --write` on staged files automatically at commit time, so most style
issues are fixed before you even get to `npm run lint`.

## What CI checks

`.github/workflows/ci.yml` runs, on every push to `main` and every PR: lint → build. The build
(tsdown) does not typecheck, so run `npm run typecheck` and `npm run test:coverage` locally.

## PR checklist

- [ ] Tests added/updated (this repo follows TDD — see [CLAUDE.md](CLAUDE.md)).
- [ ] `docs/openapi.yaml` updated if you added or changed an endpoint.
- [ ] Clear, descriptive commit messages.

## Validating the OpenAPI spec

No dependency is installed for this (kept out of scope to avoid a lint-only devDependency for a
2-endpoint spec), but you can validate or preview it with `npx` and nothing installed:

```bash
npx @redocly/cli lint docs/openapi.yaml
npx @redocly/cli build-docs docs/openapi.yaml -o docs/redoc-static.html
open docs/redoc-static.html
```
