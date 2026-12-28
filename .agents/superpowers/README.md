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

## Impeccable

[Impeccable](https://github.com/pbakaus/impeccable) is installed with its Codex layout so it lands in `.agents/skills/impeccable/`; `.kiro/skills/impeccable` is a relative symlink to it. The installer also writes Codex subagents to `.codex/agents/`. Telemetry is off in `.impeccable/config.json`.

- Installed: 4.13.21 (also in `.agents/skills/impeccable/scripts/VERSION`). Reinstall it with `DO_NOT_TRACK=1 npx impeccable@4.13.21 install --providers=codex --scope=project --yes --no-hooks`.
- Upgrade: change the version in that command (in this file, in the same commit), run it, review with `git diff`, and refresh `.agents/impeccable/LICENSE` and `NOTICE.md` from the release. Don't edit its skill files by hand. Its generated `impeccable.cmd` has CRLF line endings, so `git diff --check` flags it; leave it.
- Kiro has no design hook: run `.agents/skills/impeccable/scripts/impeccable detect <url-or-dir>` by hand.
- Claude Code: add a symlink `.claude/skills/impeccable -> ../../.agents/skills/impeccable` (the Superpowers script links only its own skills).

## Adding another tool

- Codex: reads `.agents/skills/` and `AGENTS.md` as they are. Nothing to do.
- Claude Code:
  1. Add `.claude/skills` to `link-dirs.txt`.
  2. Rerun the update script with the current tag from `VERSION`, e.g. `scripts/update-superpowers.sh v7.1.0`.
  3. Run `openspec init --tools kiro,claude --scope project` (list every tool you still use).
  4. Create `CLAUDE.md` containing `@AGENTS.md`.
