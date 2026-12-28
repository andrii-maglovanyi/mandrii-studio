# Tasks

Use Node 26 (`.nvmrc`). Commit after each task.

## 1. Style guards and baseline

- [x] 1.1 Studio style guards (design §6). Write `studio/e2e/styles.test.ts` with each check from §6 against the current CSS Modules, and run it green. Then prove each check can fail: break the CSS rule it guards (for example drop `min-height`, `text-underline-offset`/underline, the outline, a status colour, the dark value, `list-style: none`, `max-width`), run the test red with an assertion failure, and restore. Verify: `npx -w studio playwright test e2e/styles.test.ts` passes, and the commit message lists each guard with the rule broken to make it fail.
- [x] 1.2 Site style guards (design §6). Same for `web/e2e/styles.test.ts`: no bullets in the post list, smaller grey dates, a larger heading (`##`, shifted to `h3`) and a bulleted `ul` and underlined links in a post body, using an existing Markdown fixture or a new one in `web/e2e/fixtures.ts`. Prove each can fail by breaking its rule (for the body checks, add `ul { list-style: none }` and `a { text-decoration: none }` to the page's CSS for one run). Verify: `npx -w web playwright test e2e/styles.test.ts` passes, and the commit message lists each guard and how it was made to fail.
- [x] 1.3 Baseline screenshots (design §6), not committed. With both production builds running against the e2e fake APIs, capture each listed page state at 375 and 1280 px in light and dark into `$KIROCREW_SCRATCH/tailwind/before/`, with a script kept in the same folder. Verify: one PNG per state, width and scheme (28 for the studio, 12 for the site), each opened once to check it shows the intended state.

## 2. Tailwind in the studio

- [x] 2.1 Install (design §2). Install `tailwindcss` and `@tailwindcss/turbopack`, exact `4.3.5`, as devDependencies of `web` and `studio`, and add the Turbopack loader rule to both `next.config.ts` files. Verify: `npm ls tailwindcss @tailwindcss/turbopack` shows 4.3.5 under both apps, `npm audit` reports 0 vulnerabilities, `npm query ':attr(scripts, [install]), :attr(scripts, [postinstall]), :attr(scripts, [preinstall])'` lists only `esbuild`, both apps build, and both full suites still pass (no CSS imports Tailwind yet).
- [x] 2.2 Studio theme and base layer (design §3, §4). Start red: add `@import 'tailwindcss';` at the top of `studio/src/app/globals.css` and run the studio style guards; verify the link guards fail on underline or colour (Preflight). Then replace the custom properties with the `@theme` of §4 (`--color-*: initial`, the shadcn names, dark values in the media query), move the body, link, focus and selection rules into `@layer base`, and point the two CSS Modules at the new variable names. Verify: the studio style guards and the full studio suite pass.
- [x] 2.3 Studio layout and messages (design §4, §7). Restyle `layout.tsx` with utilities and delete `layout.module.css`; add `studio/src/app/message.tsx` for the five message paragraphs in `page.tsx` and restyle them, the active-tag line and the paging nav. Verify: the studio style guards and full suite pass, and `layout.module.css` is gone.
- [x] 2.4 Studio list form and rows (design §4, §7). Restyle `list-form.tsx` (one shared `control` class string for the selects) and `post-row.tsx` (status classes from a map), and the list in `page.tsx`; delete `posts.module.css` and the old custom properties. Verify: the studio style guards and full suite pass, and `grep -rn 'module.css\|--space-\|--step-' studio/src` finds nothing.

## 3. Tailwind on the site

- [x] 3.1 Site styles (design §3). Add `web/src/app/globals.css` as in §3 (no Preflight, `@source inline('sr-only')`), import it in `layout.tsx`, restyle `page.tsx` and `posts/[slug]/page.tsx` with utilities, and delete `posts.module.css`. Start red: before adding `@source inline`, run `e2e/markdown.test.ts` and verify the footnote-heading check fails on its width. Verify: the site style guards and the full site suite pass, and `grep -rn 'module.css' web/src` finds nothing.

## 4. Checks and docs

- [x] 4.1 Compare and detect (design §5, §6). Capture the same screenshots into `$KIROCREW_SCRATCH/tailwind/after/` and compare each pair with `magick compare -metric AE`. Every difference is one listed in §5; fix any other. Run `.agents/skills/impeccable/scripts/impeccable detect --json --changed` and fix or answer each finding. Verify: show the user the before/after pairs with the largest differences, and keep the detector summary in the commit message for the PR description.
- [x] 4.2 Docs. In `studio/README.md` and `web/README.md`, a short "Styles" section: Tailwind v4 through the Turbopack loader, where the theme lives, the studio's palette-only rule, the site's Preflight-off rule and why. In `docs/backlog.md`: the site's reset and post typography (`@tailwindcss/typography` or own prose styles) for the site's design change; a Tailwind class lint (for example `eslint-plugin-better-tailwindcss`) if typos in class names ever slip through. Verify by reading the three files.
- [x] 4.3 Integration. From the repo root, run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `openspec validate --all --strict`; all exit 0. Verify: `git grep -n 'module.css' -- web studio` finds nothing.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change`.
- Finish with `finishing-a-development-branch`: the PR description carries the detector summary from task 4.1.
