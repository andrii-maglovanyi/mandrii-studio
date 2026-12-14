# Design

## Context

`eslint.config.js` uses `js.configs.recommended` and typescript-eslint's `recommendedTypeChecked`, with plain `.js` files excluded from type-aware rules. CI runs `npm run lint` in the `checks` job, and any lint error fails the required check.

A trial on a copy of `main` (2026-12-14) with `eslint-plugin-sonarjs@4.2.3` and its `recommended` config showed:
- The `recommended` config turns on 230 of the plugin's 296 rules.
- There are 2 findings, both `sonarjs/no-alphabetical-sort` in `api/src/posts/posts.test.ts`, at lines 36 and 52.
- The plugin uses the project's existing `typescript@6.0.3`; its own range is `>=5 <6.1.0`.
- `npm audit` reports 0 vulnerabilities, and npm lists no new packages with install scripts.

## Goals / Non-Goals

**Goals:**
- Sonar rules run in the existing `npm run lint`, locally and in CI, with no new job or check name.
- The plugin's defaults are kept unless a rule is shown to be wrong for this project.

**Non-Goals:**
- Tuning rules before they cause a problem.

## Decisions

### 1. The plugin's `recommended` config, as errors

Add `sonarjs.configs.recommended` after `tseslint.configs.recommendedTypeChecked`. Its rules are already set to `error`, so a finding fails CI the same way any other lint error does.

*Why `recommended`:* it is SonarSource's own curated set, the same rules SonarQube uses by default for TypeScript. Rules with frequent false positives are already off, including `no-duplicate-string`.

*Alternative:* report findings as warnings, so they never fail CI. Rejected: ESLint exits 0 on warnings, and warnings that nothing enforces pile up.

*Alternative:* hand-pick a few rules, for example complexity only. Rejected: more config to maintain, and it would miss the bug-pattern rules, like the sort finding the trial turned up.

### 2. Rules kept, with a note on the strict ones

- `cognitive-complexity` (limit 15) and `no-nested-functions` (depth 4) stay on. They're the main reason to add the plugin.
- `todo-tag` stays on, so a `TODO` comment fails lint. That pushes open work into `docs/backlog.md`, which AGENTS.md already asks for. If it gets in the way, turning it off is a one-line change.
- No rule is turned off now, because none produced a false positive in the trial. Turning one off later needs a comment saying why.

### 3. Fix the sort findings in the test

Use `toSorted((a, b) => a.localeCompare(b))`. The rule's concern is real in general: the default sort compares UTF-16 code units, which puts `"B"` before `"a"`. Today's field names are lowercase ASCII, so the behaviour doesn't change, but the fix costs nothing.

*Alternative:* disable the rule in test files. Rejected: test code should be just as reliable.

### 4. Dependency

**New devDependency: `eslint-plugin-sonarjs`, exact version `4.2.3`.**
- Why: it brings SonarSource's maintainability and bug-pattern rules into the lint run we already have, with no service or extra CI job.
- Licence: LGPL-3.0. That's fine for a development tool that isn't shipped with the app, and it doesn't affect the MIT licence of your code.
- Exact pin: plugin upgrades can add rules that fail lint, so each upgrade should arrive as its own Dependabot PR. The minor and patch group allows that because a failing PR can be reviewed by itself.
- *Alternative:* SonarQube Cloud. It was ruled out earlier: it needs an external service and a third-party action, and its main extra needs coverage reports first.

## Risks / Trade-offs

- [The plugin's `typescript` range (`<6.1.0`) blocks TypeScript 6.1 or 7] → npm reports the conflict when TypeScript is upgraded. The TypeScript 7 backlog item already says to check this plugin.
- [A future plugin version adds rules that fail lint] → Dependabot proposes the update and CI fails on that PR. Fix the findings, or turn the rule off with a reason.
- [Rules overlap typescript-eslint, so one problem is reported twice] → None in the trial. If it happens, keep the typescript-eslint rule and turn off the sonar one.
