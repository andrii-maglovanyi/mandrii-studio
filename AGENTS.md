# Agent instructions

## Stack
npm workspaces monorepo, TypeScript strict. API: Fastify + Vitest.
Checks (repo root): `npm test`, `npm run lint`, `npm run typecheck`.

## Rules
- TDD: write a failing test, run it, show red; make it pass, show green. Once a test fails for the expected reason, never weaken, skip or delete it to get green; if it seems wrong, stop and ask. Exceptions: refactors that keep assertions, and old tests whose behaviour the current spec changes.
- When reporting work as done, include the check output so the user can see the proof.
- Tell the user your assumptions before writing code, so they can correct them early.
- Never edit `openspec/specs/` or a change's proposal/specs/design unless the user asked for that OpenSpec step. Ticking `tasks.md` checkboxes during apply is fine. If a spec looks wrong, stop and ask.
- No new dependency without asking: say what, why, and the alternative.
- Stay within the current change. Put new ideas and unrelated issues in `docs/backlog.md`.

## Workflow
Skills are in `.agents/skills/`. Each change lives on branch `change/<name>` from `main`, created before propose.
1. Plan: `openspec-explore` if unclear, then `openspec-propose`; commit the artifacts. No code until the user has reviewed them. Behaviour-neutral fixes skip this.
2. Build: `openspec-apply-change`, test first; commit after each task (code review diffs these commits).
3. Finish: `requesting-code-review`, then `openspec-archive-change` (so spec updates merge with the code), then `finishing-a-development-branch`.

UI design (Impeccable, `web/PRODUCT.md`) works inside this lifecycle, never beside it:
- OpenSpec owns scope, requirements, design and approval. Use `shape` during explore/propose and record the result in the change's `design.md`; use design commands during apply. When a UI change's tasks are done, run Impeccable `audit` (it includes the detector) on the changed pages before `requesting-code-review`: fix P0–P1 findings in the change, put P2–P3 in `docs/backlog.md`.
- Routine UI behaviour fixes: OpenSpec, TDD and `audit` once at the end; no new-work or critique. Full critique only for major pages, redesigns or pre-release.
- When Impeccable asks for one of its agents, spawn a generic isolated subagent whose prompt is that role's `developer_instructions` from `.agents/skills/impeccable/agents/<role>.toml`, plus the inputs the skill lists.

`superpowers:<name>` means skill `<name>`. Skip references to skills that aren't installed. Skill maintenance: `.agents/superpowers/README.md`.
