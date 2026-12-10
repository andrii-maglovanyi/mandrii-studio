# Backlog

Ideas, bugs and improvements noticed outside the current change. One line each, newest at the bottom. Turn an item into an OpenSpec change when it's ready to be planned.

- Impeccable UI skill (github.com/pbakaus/impeccable), once web/ has first pages: `npx impeccable install --scope=project`, add its .gitignore block, decide on telemetry, run `/impeccable init`. Kiro has no design hook, so run `npx impeccable detect` manually or in CI. Use `shape` inside OpenSpec design, not instead of it.
- Playwright: e2e tests (contact form, QR redirects) and visual checks; needed for Impeccable's rendered-page rules.
- OpenAPI tooling: contract linter (Spectral or Redocly) and type generation (openapi-typescript).
- CI on GitHub Actions: `npm test`, `npm run lint`, `npm run typecheck`, `impeccable detect`.
- After CI exists: protect `main` (require PR + passing CI). GitHub blocks this for private repos on the Free plan ("Upgrade to GitHub Pro or make this repository public"). Options: GitHub Pro, make the repo public, or a local pre-push hook that refuses direct pushes to `main`.
- Pre-commit hooks (lefthook or husky): lint, typecheck and secret scanning (gitleaks) before each commit. Platform API keys (Telegram, Meta, YouTube, TikTok) make a leaked key the likeliest costly mistake.
- Maybe: docs MCP (e.g. Context7) for current library docs, only if agents keep getting APIs wrong; adds tool definitions to every session.
- Group the npm/Fastify/Vitest/lint/Playwright/CI setup into one "project scaffolding" OpenSpec change.
- Maybe: split TDD into a test-writer agent (test files only) and an implementer agent (no test files), plus a `git diff --name-only` check per role. Kiro custom agents can deny `fs_write` per path (shell needs limiting or the sandbox). Not worth it yet: ~2x tokens per task, and the AGENTS.md TDD rule plus review covers it. Revisit if agents weaken tests anyway or tasks run unattended.
