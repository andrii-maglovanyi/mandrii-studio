# Skills maintenance

All skills live in `.agents/skills/`. Tool folders (`.kiro/skills/`, later `.claude/skills/`) hold relative symlinks to them.

## Superpowers

Five skills from [obra/superpowers](https://github.com/obra/superpowers) are vendored (see `skills.txt`). Brainstorming, writing-plans and executing-plans are left out on purpose: OpenSpec covers planning and execution.

- Update to the latest release: `scripts/update-superpowers.sh`
- Update to a specific tag: `scripts/update-superpowers.sh v7.1.0`
- Add or remove skills: edit `skills.txt`, then rerun the script.
- The installed version is recorded in `VERSION`. Don't edit vendored skill files by hand; the script overwrites them.

## OpenSpec

Run `openspec update` after upgrading the OpenSpec CLI.

## Adding another tool

- Codex: reads `.agents/skills/` and `AGENTS.md` as they are. Nothing to do.
- Claude Code:
  1. Add `.claude/skills` to `link-dirs.txt`.
  2. Rerun the update script with the current tag from `VERSION`, e.g. `scripts/update-superpowers.sh v7.0.2`.
  3. Run `openspec init --tools kiro,claude --scope project` (list every tool you still use).
  4. Create `CLAUDE.md` containing `@AGENTS.md`.
