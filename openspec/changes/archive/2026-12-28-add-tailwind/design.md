# Design

## Context

- `studio/` has a token set in `src/app/globals.css` (11 colours, each with a dark value from `prefers-color-scheme`, a type scale `--step--1` to `--step-2`, spacing `--space-1` to `--space-8`) and two CSS Modules (`posts.module.css` 153 lines, `layout.module.css` 24 lines). Every control is native HTML; pages work without JavaScript.
- `web/` has no global CSS: pages rely on the browser's default styles, including the Markdown post body (heading sizes, list bullets, link underlines). Its one CSS Module (27 lines) removes list bullets, greys the dates, sets the body's line height and hides remark-gfm's "Footnotes" heading (class `sr-only`, which remark-gfm writes into the HTML).
- Both apps build with Turbopack (`next build`, Next 16.5.3). Tests run the production build in Playwright, studio pages with JavaScript off.
- A trial install in a scratch worktree: Tailwind's loader built `web/` with a 4.8 kB stylesheet, `sr-only` was generated through `@source inline`, `npm audit` reported 0 vulnerabilities, and the only package with an install script is still `esbuild` (already denied in `allowScripts`).

## Goals / Non-Goals

**Goals:**
- Every style in both apps comes from Tailwind utilities, the studio's `@theme`, or a short base layer; no CSS Modules remain.
- Same content, controls and behaviour; the guarded properties (§6) unchanged; any other visual difference small and listed (§5).
- Token names the next studio change can build on, including with shadcn/ui.

**Non-Goals:**
- Redesigning anything. The site keeps the browser's look, the studio its current look.
- Component abstractions beyond what removes real repetition (§4).

## Decisions

### 1. Tailwind CSS v4, not CSS Modules

| | Tailwind CSS v4 | CSS Modules (today) |
|---|---|---|
| Next.js | recommended "for most styling needs"; set up by `create-next-app` ([Next.js CSS guide](https://nextjs.org/docs/app/getting-started/css)) | built in, documented as the option "for custom scoped CSS when needed" |
| Consistency | one scale for spacing, type, radius and breakpoints; the studio's own palette only (§3) | each file picks its own values from custom properties |
| Change cost | styles sit on the element; deleting a component deletes its styles | a class per element in a separate file; unused rules are easy to leave behind |
| Ecosystem | shadcn/ui, Tailwind-based examples and most current component docs | needs translating from Tailwind examples |
| Cost | two dev packages, one loader rule per app, long class lists on busy elements | none |

Alternatives also rejected: Sass (no scale or theme, only nicer CSS), CSS-in-JS (libraries that inject styles at runtime work only in Client Components, per the [Next.js CSS-in-JS guide](https://nextjs.org/docs/app/guides/css-in-js)), vanilla-extract or Panda CSS (typed and zero-runtime, but a smaller ecosystem than Tailwind for no gain here).

### 2. Setup: Turbopack loader, per app, exact versions

- As the Next.js guide shows for Turbopack: `tailwindcss` and `@tailwindcss/turbopack` as devDependencies, and `turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } }` in each `next.config.ts`. No PostCSS config (that path is for webpack and Rspack builds).
- Installed in `web/` and `studio/`, not at the root: each app builds its own CSS, and npm hoists one copy anyway.
- Exact `4.3.5` for both: the loader and `tailwindcss` must stay on the same version. Dependabot's existing `npm-minor-patch` group updates them together in one PR for minor and patch releases. A major release or a security update would have arrived as two PRs, so the code review added `tailwind-major` and `tailwind-security` groups that keep the two together; minor and patch updates stay in `npm-minor-patch`, as the supply-chain-security spec requires one PR for those.
- Tailwind scans each app's own folder for class names (it skips `node_modules` and git-ignored files), so `web/` and `studio/` generate classes from their own files only. That includes READMEs, comments and e2e files, so a few unused utilities end up in the CSS (a few hundred bytes; narrowing the scan with `source()` is in the backlog).

### 3. The reset: on in the studio, off on the site

Tailwind's base layer (Preflight) removes browser defaults: heading sizes, margins, list bullets, link colour and underline.

- **Studio: on.** The studio already resets most of this itself, and it is the app that will grow components. Its base layer puts back what the studio relies on: links in the primary colour, underlined, with `text-underline-offset: 0.15em`; the 2 px focus outline in the ring colour; the browser's tap highlight (Preflight makes it transparent, and with no JavaScript it is a tap's only feedback while the next page loads); the text selection colour; `tabular-nums` on the body; `color-scheme: light dark`.
- **Site: off.** With Preflight on, a post body would lose its heading sizes, bullets and link underlines; putting them back means either `@tailwindcss/typography` (a third package) or hand-written prose styles, and both are design decisions for the site's own design change. `web/src/app/globals.css` imports only the theme and utilities layers:

  ```css
  @layer theme, base, components, utilities;
  @import 'tailwindcss/theme.css' layer(theme);
  @import 'tailwindcss/utilities.css' layer(utilities);
  @source inline('sr-only');
  ```

  `@source inline('sr-only')` makes Tailwind generate the class remark-gfm writes into the HTML, because Tailwind never scans `node_modules`. The site's CSS Module rule for it goes away. The site's own classes use Tailwind's default palette (`text-neutral-600` for the dates) until the site has a palette.

### 4. Studio tokens in `@theme`, under shadcn/ui's names

The studio's `@theme` starts with `--color-*: initial`, which removes Tailwind's default palette (red, blue, neutral and the rest) from the studio. So only the studio's colours exist, and a class such as `bg-blue-500` generates nothing. Then:

| Today | Theme variable | Utility examples |
|---|---|---|
| `--surface` | `--color-background` | `bg-background` |
| `--text` | `--color-foreground` | `text-foreground` |
| `--surface-2` | `--color-muted` | `bg-muted` |
| `--muted` | `--color-muted-foreground` | `text-muted-foreground` |
| `--border` | `--color-border` | `border-border` |
| `--accent` | `--color-primary` (and `--color-primary-foreground` = background) | `bg-primary text-primary-foreground` |
| `color-mix(--accent 85%, --text)` | `--color-primary-hover` | `hover:bg-primary-hover` |
| `--focus` | `--color-ring` | base layer outline |
| `--draft-bg` / `--draft-text` | `--color-draft` / `--color-draft-foreground` | `bg-draft text-draft-foreground` |
| `--published-bg` / `--published-text` | `--color-published` / `--color-published-foreground` | |

Why these names: they are shadcn/ui's semantic names (its theming docs use `background`, `foreground`, `muted`, `muted-foreground`, `border`, `primary`, `ring`). If the next change adopts shadcn/ui, its components read these tokens without renaming; if it doesn't, they are still ordinary role names. shadcn also uses tokens the studio doesn't define yet (`card`, `popover`, `secondary`, `accent`, `destructive`, `input`, and `white`/`black` for overlays). With the default palette off, a class naming a missing token generates nothing, so that change adds them (backlog). `primary` is used for the link and button colour because shadcn's `accent` means a hover background.

Dark mode stays on the system setting: the theme variables get their dark values in `@media (prefers-color-scheme: dark) { :root { ... } }`, so utilities need no `dark:` variants.

The rest uses Tailwind's defaults, which match today's values exactly or nearly:
- Spacing: `--space-1/2/3/4/6/8` are 0.25 to 2 rem, exactly Tailwind's `1/2/3/4/6/8` (`--spacing: 0.25rem`). Removed.
- Touch targets: `2.75rem` is `min-h-11`. Radius: `6px` is `rounded-md`, `4px` is `rounded`, `999px` is `rounded-full`.
- The narrow-screen breakpoint `40rem` is Tailwind's `sm`, so the touch-target rules use `max-sm:`.
- The page width `60rem` is `max-w-240`.
- Type: `--step-0/1` are `text-base`/`text-lg` exactly; `--step--1` (0.889 rem) becomes `text-sm` (0.875) and `--step-2` (1.266 rem) becomes `text-xl` (1.25). Both differences are in §5. Fonts: Tailwind 4.3.5's default `font-sans` starts with `-apple-system` and omits `system-ui`, which some Linux desktops need for their UI font, so the studio's `@theme` sets `--font-sans` to its old stack (`system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`), guarded by a font check. The site has no font of its own and keeps the browser's default.

### 5. Visual differences accepted

- Small text 14.2 px → 14 px, and its line height 1.5 → Tailwind's 1.43 for `text-sm`.
- The `h1` 20.3 px → 20 px, so everything below it moves up by 1 px.
- The tag slug in "Tag: `long`" uses Tailwind's monospace font stack instead of the browser's `monospace`, and grows from about 13 px to 16 px: Preflight gives `code` `font-size: 1em`.
- The narrow-screen touch-target rules used `max-width: 40rem`, which includes exactly 640 px; `max-sm:` means below 640 px. At exactly 640 px wide, the title, tag, "Remove tag" and message links lose their 44 px minimum height. Accepted: one width, on a laptop-sized window.
- `hover:` applies only on devices that can hover (Tailwind v4 wraps it in `@media (hover: hover)`), so the button's hover colour no longer sticks after a tap on a phone. An improvement.
- On the site, the dates' grey `#555` → about `#525252` (`text-neutral-600`) and 0.9 rem → `text-sm`; the post body's line height 1.6 → `leading-relaxed` (1.625). The dates' line height becomes `text-sm`'s 1.43 instead of the browser's `normal`.

Anything else that shows up in the before/after screenshots (§6) is a bug in the migration and is fixed, not accepted.

### 6. Proving nothing broke

The migration is a refactor, so the existing Playwright and Vitest suites must stay green unchanged. They check content, links and layout bounds, not styles, so the change adds style guards first:

- `studio/e2e/styles.test.ts`: at 375 px, the title, tag links, "Remove tag", message links, page links, the three selects and the button are at least 44 px tall; links are underlined and in the primary colour; a focused link has a 2 px outline in the ring colour; the Draft and Published words, the "Show" button (background, text and border), a select (background, text and border) and the grey labels have their colours, each in light and in dark (Playwright's `colorScheme`); `color-scheme` is `light dark`; text uses `system-ui` first; the tap highlight isn't transparent; the post list shows no bullets; at 1280 px `main` is 960 px wide and centred.
- `web/e2e/styles.test.ts`: the post list shows no bullets; the dates are smaller than body text and grey; in a post body a heading (`##`, shifted to `h3`) is larger than the body text, a `ul` shows bullets and links are underlined (guards against Preflight sneaking in); the existing footnote-heading check stays.

Each guard passes on today's CSS Modules and is then proven able to fail by breaking the rule it guards (AGENTS.md TDD rule). Turning Preflight on in the studio before its base layer exists is the first real red: the link-underline and colour guards fail.

Then two checks no test covers:
- Before/after screenshots of every page state (studio: list, tag filter, empty, bad link, stale page link, 404, error; site: home, a Markdown post, 404) at 375 and 1280 px, light and dark, compared with ImageMagick `compare`. Only the §5 differences may show. The screenshots stay in the session's scratch folder, not the repo: they depend on the machine's fonts.
- `.agents/skills/impeccable/scripts/impeccable detect --json --changed` on the changed pages; its summary goes into the PR description.

### 7. Repetition: plain class strings, no `@apply`

Tailwind's advice for repeated styles is a component or a loop, and `@apply` only as a last resort. The three selects in `list-form.tsx` share one `const control = '...'` string; the five message paragraphs in `page.tsx` become a small `Message` component in `studio/src/app/message.tsx`, and the four page headings a `PageTitle` in `studio/src/app/page-title.tsx` (Preflight also resets the heading's weight, which came from the browser before). The status badge picks its classes from a `{ draft: '...', published: '...' }` map. No `clsx` or `tailwind-merge` until a component takes outside classes.

## Risks / Trade-offs

- [Preflight changes a native control's look in the studio (selects, button)] → the studio's controls already set their border, radius, font, colour and background explicitly; the screenshots at both widths catch the rest.
- [A typo in a class name generates no CSS and no error] → the style guards cover the properties that matter, the screenshots cover the rest; a Tailwind lint plugin goes to the backlog.
- [Long class lists are harder to read than a named CSS class] → §7 extracts the repeated ones; elements with many classes get a line break per group.
- [The site's unstyled-by-default look depends on Preflight staying off] → the web style guards fail if it is turned on by accident.
- [Two packages pinned exactly drift from patch releases] → the existing Dependabot group proposes both together each week; the `tailwind-major` and `tailwind-security` groups keep majors and security fixes in one PR too.

## Migration Plan

One PR. Rollback is reverting it: no data, API or URL changes.
