# Mandrii Studio

Personal blog and creator studio for [mandrii.com](https://mandrii.com).

## Set up on a new machine

1. Clone the repo.
2. Install the OpenSpec CLI (these files were generated with 2.4.2): see [OpenSpec](https://github.com/Fission-AI/OpenSpec). Check with `openspec --version`.
3. Open the project in your AI tool and trust the workspace; untrusted workspaces don't load project skills or steering.

4. Install Node 26 (an `.nvmrc` is included: run `nvm use`), then `npm install` in the repo root. npm refuses to install on another Node version (`engine-strict` in `.npmrc`).
5. Install the browser for the page tests (web and studio): `npx playwright install chromium`.
6. Install Docker Desktop (or another Docker engine with Compose v2). The API and its tests need the local PostgreSQL from `compose.yaml`: copy `.env.example` to `.env`, set a password, then `docker compose up -d --wait`. Details: [api/README.md](api/README.md#database).

Nothing else is needed: the Superpowers, OpenSpec and Impeccable skills are committed in `.agents/skills/`. Impeccable downloads its engine binary into `~/.impeccable/bin/` on first use; its telemetry is off for the project in `.impeccable/config.json`.

## Services

- `api/`: HTTP API (posts, publishing, tags, contact form, health). How to run and test it: [api/README.md](api/README.md).
- `web/`: the public site (Next.js): the post list and post pages, reading only the API. How to run and test it: [web/README.md](web/README.md).
- `studio/`: the owner's studio (Next.js): the post list with filters, sorting and paging, reading only the API. Runs on 127.0.0.1 only until owner login exists. How to run and test it: [studio/README.md](studio/README.md).
- `packages/api-client`: the typed API client both front ends use, generated from `api/openapi.yaml`: [packages/api-client/README.md](packages/api-client/README.md).

## Run everything locally

```sh
npm run dev
```

This starts PostgreSQL (`docker compose up -d --wait postgres`), then runs the API, the studio and the public site together in one terminal, with their logs mixed:

| Service | Address |
|---|---|
| API | http://127.0.0.1:3000 |
| Studio | http://127.0.0.1:3002 (use `127.0.0.1`, not `localhost`) |
| Public site | http://localhost:3001 |

Ctrl+C stops all three; the database keeps running (`docker compose stop` stops it). If one of them stops on its own, the others go on; to run one alone, use its own command from its README.

## How work is done

- Agent rules and the development workflow: `AGENTS.md`.
- Specs and changes: `openspec/`. Project context for OpenSpec: `openspec/config.yaml`.
- Ideas for later: `docs/backlog.md`.
- Updating skills or adding another AI tool: `.agents/superpowers/README.md`.

## Checks and CI

Every pull request to `main`, and every push to `main`, runs `.github/workflows/ci.yml`:

- `checks`: `npm ci`, then lint and typecheck, then PostgreSQL from `compose.yaml` (`docker compose up -d --wait`, with a throwaway password), then tests for all workspaces (the web and studio page tests run in Chromium, installed by the job), on the Node version in `.nvmrc`. Lint includes SonarSource's rules (`eslint-plugin-sonarjs`, recommended set); turning a rule off needs a comment in `eslint.config.js` saying why.
- `dependency-review` (pull requests only): fails if the PR adds a dependency with a known vulnerability of moderate severity or higher.

Run the same checks locally from the repo root:

```sh
npm ci
npm run lint
npm run typecheck
npm test
```

`npm test` runs every workspace's `test` script at the same time (`packages/workspace-tests`). It prints each suite's output whole when that suite ends, then a summary, and fails if any suite failed. Ctrl+C stops every suite and its test servers. The runner uses POSIX process groups, so it runs on macOS and Linux, not Windows. To watch one suite as it runs, use `npm test -w <workspace>`. Run one full `npm test` at a time: the API tests share one test database, and the page tests use fixed ports.

CI doesn't validate specs (the OpenSpec CLI currently pulls in a vulnerable `tar`), so after editing anything in `openspec/`, run `openspec validate --all --strict`.

Configured in GitHub settings, not in the repo:

- Ruleset `main`: pull request required with review threads resolved, squash merge only, linear history, no force push or deletion, no bypass. `checks` and `dependency-review` must pass, and a new CodeQL alert of high or critical security severity, or of error severity, blocks the merge.
- Actions (Settings → Actions → General): only actions created by GitHub or by this account, pinned to a full commit SHA.
- Code scanning: CodeQL default setup (JavaScript/TypeScript), on pull requests, on `main` and weekly.
- Dependabot: alerts and security updates are on. Weekly version updates (npm, the Postgres image in `compose.yaml`, workflow actions) are configured in `.github/dependabot.yml`.

## Licence

The code is MIT-licensed (see `LICENSE`). Posts, images, videos and other content, and the Mandrii name and logo, are © Andrii Maglovanyi, all rights reserved, and are not covered by the MIT licence.

The vendored Superpowers skills in `.agents/skills/` are © Jesse Vincent, under their own MIT licence (`.agents/superpowers/LICENSE`).

The Impeccable skill in `.agents/skills/impeccable/` (and its Codex agents in `.codex/agents/`) is © 2025 Paul Bakaus, under the Apache License 2.0 (`.agents/impeccable/LICENSE`, notices in `.agents/impeccable/NOTICE.md`). It is installed unmodified.
