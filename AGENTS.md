# Agent instructions

## Stack
npm workspaces monorepo, TypeScript strict. API: Fastify + Vitest.
Checks (repo root): `npm test`, `npm run lint`, `npm run typecheck`.

## Rules
- TDD: write a failing test, run it, show red; make it pass, show green.
- Before saying done/fixed/passing, run the checks and quote their output.
- List assumptions before writing code.
- Never edit `openspec/specs/` or a change's proposal/specs/design unless the user asked for that OpenSpec step. Ticking `tasks.md` checkboxes during apply is fine. If a spec looks wrong, stop and ask.
- No new dependency without asking: say what, why, and the alternative.
- Stay within the current change. Put new ideas and unrelated issues in `docs/backlog.md`.

## Workflow
Skills are in `.agents/skills/`.
1. Plan: `openspec-explore` if unclear, then `openspec-propose`. No code until the user has reviewed the artifacts. Behaviour-neutral fixes skip this.
2. Build: `openspec-apply-change`, test first.
3. Bugs: `systematic-debugging` before proposing a fix.
4. Finish: `requesting-code-review`, `finishing-a-development-branch`, `openspec-archive-change`.

`superpowers:<name>` means skill `<name>`. Skip references to skills that aren't installed. Skill maintenance: `.agents/superpowers/README.md`.
