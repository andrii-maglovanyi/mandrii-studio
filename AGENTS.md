# Agent instructions

## Workflow

This project uses OpenSpec for planning and a few Superpowers skills for engineering discipline. All skills live in `.agents/skills/`.

1. **Plan with OpenSpec.** For any new feature or behaviour change, use `openspec-propose` (or `openspec-explore` first when the idea is unclear). Do not write code before the change's artifacts exist and the user has reviewed them.
2. **Build with `openspec-apply-change`,** following `test-driven-development` for each task: write a failing test, make it pass, refactor.
3. **When something breaks,** use `systematic-debugging` before proposing a fix.
4. **Before claiming a task is done,** use `verification-before-completion`: run the checks and quote their output.
5. **When the change is complete,** use `requesting-code-review`, then `finishing-a-development-branch`, then `openspec-archive-change`.

Small fixes that change no behaviour (typos, dependency bumps) can skip step 1.

## Skill notes

- Superpowers skills refer to each other as `superpowers:<name>`. Here that means the skill named `<name>` in `.agents/skills/`.
- Only five Superpowers skills are installed (see `.agents/superpowers/skills.txt`). If a skill refers to one that is not installed, such as `writing-skills`, carry on without it.
- Superpowers brainstorming, writing-plans and executing-plans are deliberately not installed: OpenSpec covers planning and execution.

## Maintaining the skills

- Superpowers: edit `.agents/superpowers/skills.txt` if needed, then run `scripts/update-superpowers.sh` (latest release) or `scripts/update-superpowers.sh <tag>`. The installed version is recorded in `.agents/superpowers/VERSION`. Do not edit vendored skill files by hand; the script overwrites them.
- OpenSpec: run `openspec update` after upgrading the OpenSpec CLI.
- Adding another tool: Codex reads `.agents/skills/` and `AGENTS.md` as they are. For Claude Code, add `.claude/skills` to `.agents/superpowers/link-dirs.txt`, rerun the update script with the current ref from `VERSION` (e.g. `scripts/update-superpowers.sh v7.0.2`), run `openspec init --tools kiro,claude --scope project` (list every tool you still use), and create `CLAUDE.md` containing `@AGENTS.md`.
