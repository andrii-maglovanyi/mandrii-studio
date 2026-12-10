# Backlog

Ideas, bugs and improvements noticed outside the current change. One line each, newest at the bottom. Turn an item into an OpenSpec change when it's ready to be planned.

- Impeccable UI skill (github.com/pbakaus/impeccable), once web/ has first pages: `npx impeccable install --scope=project`, add its .gitignore block, decide on telemetry, run `/impeccable init`. Kiro has no design hook, so run `npx impeccable detect` manually or in CI. Use `shape` inside OpenSpec design, not instead of it.
- Playwright: e2e tests (contact form, QR redirects) and visual checks; needed for Impeccable's rendered-page rules.
- OpenAPI tooling: contract linter (Spectral or Redocly) and type generation (openapi-typescript).
- CI on GitHub Actions: `npm test`, `npm run lint`, `npm run typecheck`, `impeccable detect`. Needs a remote first.
- Pre-commit hooks (lefthook or husky): lint and typecheck before each commit.
- Maybe: docs MCP (e.g. Context7) for current library docs, only if agents keep getting APIs wrong; adds tool definitions to every session.
- Group the npm/Fastify/Vitest/lint/Playwright/CI setup into one "project scaffolding" OpenSpec change.
