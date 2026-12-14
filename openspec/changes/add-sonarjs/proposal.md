# Proposal

## Why

ESLint with typescript-eslint catches type and correctness mistakes, but nothing flags code that is hard to read or maintain: functions that are too complex, duplicated branches, or bug patterns such as an unreliable default sort. Adding SonarSource's rules now is cheap, because the codebase is small and the trial run found only 2 issues. CI already fails on lint errors, so the new rules are enforced from the first commit.

## What Changes

- New devDependency `eslint-plugin-sonarjs`, exact version 4.2.3.
- `eslint.config.js` turns on the plugin's `recommended` rule set for all linted files.
- The 2 current findings are fixed: both are `sonarjs/no-alphabetical-sort`, where `.sort()` without a compare function is used in `api/src/posts/posts.test.ts`.
- `README.md` mentions the extra rules, and the backlog entry for this change is removed.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
None. This is tooling: what CI runs (`npm run lint`) and how it gates merging stay the same, so no spec changes (`skip_specs: true`).

## Out of scope

- SonarQube Cloud or any other external service.
- Rules outside the plugin's `recommended` set, and severity changes beyond the ones in design.md.
- Refactoring code the rules don't flag.

## Impact

- `package.json`, `package-lock.json` (the trial install added 163 lockfile lines, with `npm audit` reporting 0 vulnerabilities and no new install scripts), `eslint.config.js`, one test file, `README.md`, `docs/backlog.md`.
- The new dependency needs your approval at apply, per AGENTS.md; design.md gives the reason and the alternative.
- Lint time goes from about 1.8 s to 2.0 s locally.
