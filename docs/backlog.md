# Backlog

Ideas, bugs and improvements noticed outside the current change. One line each, newest at the bottom. Turn an item into an OpenSpec change when it's ready to be planned.

- Impeccable UI skill (github.com/pbakaus/impeccable), once web/ has first pages: `npx impeccable install --scope=project`, add its .gitignore block, decide on telemetry, run `/impeccable init`. Kiro has no design hook, so run `npx impeccable detect` manually or in CI. Use `shape` inside OpenSpec design, not instead of it.
- Playwright: e2e tests (contact form, QR redirects) and visual checks; needed for Impeccable's rendered-page rules.
- OpenAPI tooling: contract linter (Spectral or Redocly) and type generation (openapi-typescript).
- CI on GitHub Actions: `npm test`, `npm run lint`, `npm run typecheck`, `impeccable detect`.
- After CI exists: add "Require status checks to pass" to the `main` ruleset, and in Settings → Actions → General allow only GitHub-created and selected actions.
- Pre-commit hooks (lefthook or husky): lint, typecheck and secret scanning (gitleaks) before each commit. Platform API keys (Telegram, Meta, YouTube, TikTok) make a leaked key the likeliest costly mistake.
- Maybe: docs MCP (e.g. Context7) for current library docs, only if agents keep getting APIs wrong; adds tool definitions to every session.
- Group the npm/Fastify/Vitest/lint/Playwright/CI setup into one "project scaffolding" OpenSpec change.
- Maybe: split TDD into a test-writer agent (test files only) and an implementer agent (no test files), plus a `git diff --name-only` check per role. Kiro custom agents can deny `fs_write` per path (shell needs limiting or the sandbox). Not worth it yet: ~2x tokens per task, and the AGENTS.md TDD rule plus review covers it. Revisit if agents weaken tests anyway or tasks run unattended.
- Bilingual posts (/en and /uk): write in one language (picked or detected), a model drafts the other on save, owner reviews and edits before publishing each language. One shared English slug; translations hang off the post. Track which source version a translation came from so edits mark it stale instead of overwriting manual fixes. Add hreflang links. Likely the Studio AI service's job, via a queue.
- When publishing exists: freeze the slug of a published post, or keep redirects from old slugs.
- Once posts are in a database: consider a trash/undo instead of permanent delete.
- If edits ever clash (two tabs): version check on PATCH with ETag / If-Match.
- Move to TypeScript 7 when typescript-eslint supports it (needs the TS 7.1 compiler API).
- Next change after add-ci: `eslint-plugin-sonarjs` (4.x, supports ESLint 10, LGPL-3.0, dev only) for complexity, duplication and code-smell rules in the existing lint run. Needs dependency approval. Its own `typescript` dependency is capped below 6.1, so check it before the TypeScript 7 move. Turn off rules that overlap typescript-eslint or are noisy in tests. SonarQube Cloud (the platform) skipped for now: CodeQL covers security, and its main extra, coverage history, needs coverage reports first.
