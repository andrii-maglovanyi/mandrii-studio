# Proposal

## Why

`web/` and `studio/` are styled with CSS Modules, chosen by default rather than compared. The Next.js CSS guide recommends Tailwind CSS for most styling, `create-next-app` sets it up, and the next studio change (a production-ready post list) will add much more UI: a table, tabs, search, icons and probably shadcn/ui components, which are written in Tailwind. Moving now is cheap, because the two apps have 277 lines of CSS in four files; after the next studio change it would cost several times more.

## What Changes

- New devDependencies in `web/` and `studio/`: `tailwindcss` and `@tailwindcss/turbopack`, both exact version 4.3.5. Each app's `next.config.ts` runs Tailwind's Turbopack loader on CSS.
- The studio's design tokens (colours with their dark values, type sizes, spacing) move into Tailwind's `@theme`, under the semantic names shadcn/ui also uses (`background`, `foreground`, `muted`, `primary`, `ring`...), and Tailwind's default colour palette is switched off in the studio.
- Every page in both apps is restyled with utility classes. All four CSS files are removed or replaced: `studio/src/app/posts.module.css`, `studio/src/app/layout.module.css` and `web/src/app/posts.module.css` are deleted, and `studio/src/app/globals.css` holds only the Tailwind import, the theme and the base styles. `web/` gains a `globals.css` with Tailwind's theme and utilities, without its reset (design §3).
- New Playwright checks of the styles that matter for use (touch-target heights, visible link underlines, focus outlines, status colours in light and dark, the hidden footnote heading, Markdown defaults on the site), written and proven able to fail before the migration and kept afterwards.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
None. Pages show the same content, controls, links and statuses, and every spec scenario keeps passing, so no spec changes (`skip_specs: true`). Small visual differences within Tailwind's scale are listed in design §5.

## Out of scope

- The production-ready studio post list (table, tabs, search, icons, shadcn/ui): the next changes.
- The public site's visual design: Tailwind's reset on the site and a typography plugin for post bodies wait for that change (design §3).
- shadcn/ui, Lucide, `clsx`, `tailwind-merge` and any other UI package.
- A shared UI or theme package between the two apps.
- Prettier, class-sorting and Tailwind lint plugins (backlog).

## Impact

- `web/` and `studio/`: `package.json`, `next.config.ts`, `src/app/**` (layouts, pages, components, CSS), new `e2e/styles.test.ts` in each; `package-lock.json` (the trial install added 411 lines, `npm audit` 0 vulnerabilities, no new install scripts: `@tailwindcss/oxide` ships prebuilt binaries as optional packages).
- The user approved the two new packages in chat on 2026-12-28 by asking for this change. The alternative is staying on CSS Modules (design §1).
- `docs/backlog.md`: the site-reset and Tailwind-lint follow-ups.
