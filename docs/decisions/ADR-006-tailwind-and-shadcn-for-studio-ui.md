# ADR-006: Style both apps with Tailwind CSS, and build the studio's components with shadcn/ui on Base UI

- Status: Accepted
- Date: 2027-01-01. Recorded after the fact: Tailwind was chosen in add-tailwind (merged 2026-12-28, #32; decisions 1–4 and 7), and shadcn/ui on Base UI and the slate, orange and zinc look in upgrade-studio-post-list (merged 2026-12-29, #35; decisions 1 and 7). Their `design.md` files, under `openspec/changes/archive/2026-12-28-add-tailwind/` and `openspec/changes/archive/2026-12-29-upgrade-studio-post-list/`, have the full reasoning. Later changes built on that foundation: add-studio-theme-toggle (#36) added the System, Light or Dark choice and the custom `dark` variant, and polish-studio-list (#38) added Base UI toasts. `studio/README.md` has the day-to-day rules.

## Context

Before add-tailwind, the studio had a hand-written token set and two CSS Modules, and the public site had one small CSS Module on top of the browser's default styles. The studio was about to grow menus, dialogs and bottom sheets, which need correct focus, keyboard and ARIA behaviour.

The constraints that shape the choice:

- Solo developer: one way of styling across both Next.js apps (ADR-004), and as little custom CSS to maintain as possible.
- Server Components by default: styles must not need a runtime that works only in Client Components.
- The studio's look is its own (`studio/PRODUCT.md`). A component library must take the studio's palette, not bring its own.
- WCAG 2.2 AA in the studio, 44 px targets on a phone.
- The public site has no design yet; its post bodies rely on the browser's default heading sizes, bullets and link underlines.
- No new dependency without the owner's approval.

## Options considered

Styling:

- **Tailwind CSS v4**: one scale for spacing, type, radius and breakpoints, styles on the element, the approach Next.js recommends, and the one most component examples are written in.
- **CSS Modules** (what we had): built in and scoped, but each file picks its own values, and unused rules are easy to leave behind.
- **Sass**: nicer CSS, but no scale or theme.
- **CSS-in-JS**: libraries that inject styles at runtime work only in Client Components.
- **vanilla-extract or Panda CSS**: typed and zero-runtime, but a smaller ecosystem than Tailwind for no gain here.

Studio components:

- **shadcn/ui on Base UI**: shadcn's CLI copies each component's source into the repo, and Base UI supplies the behaviour and accessibility. Styled with Tailwind v4.
- **shadcn/ui on Radix**: shadcn's former default base. Base UI was its default when this was chosen.
- **React Aria Components**: the strongest accessibility support, but shadcn has no first-party styles for it, so we would write all of them.
- **Mantine or HeroUI**: complete styled libraries whose theming would fight the studio's tokens.
- **Our own components**: a menu or dialog with correct focus and keyboard behaviour is what these libraries exist for.

## Decision

Both apps style with Tailwind CSS v4, and the studio's interactive components are shadcn/ui on Base UI, with Lucide icons. We chose Tailwind over CSS Modules for its shared scale and because deleting a component deletes its styles; over CSS-in-JS because Tailwind's styles are built ahead of time and work in Server Components without a runtime. We chose shadcn/ui on Base UI because it gives tested behaviour and accessibility while the studio owns the markup and classes, so the studio's palette and tokens stay in charge.

What this includes:

1. **Tailwind per app.** `tailwindcss` and `@tailwindcss/turbopack`, pinned to the same exact version in `web/` and `studio/`, through Turbopack's loader (no PostCSS config). Dependabot groups keep the two packages in one PR.
2. **The studio's palette is the only palette.** The studio's `@theme` removes Tailwind's default colours and defines its own under shadcn's semantic names (`background`, `foreground`, `muted`, `primary`, `ring` and so on), so a class naming any other colour generates nothing. Dark values first followed the system setting; since add-studio-theme-toggle they follow the owner's Theme choice through a custom `dark` variant, never a bare `prefers-color-scheme` query.
3. **The site keeps the browser's look.** `web/` imports Tailwind's theme and utilities without its reset (Preflight), so post bodies keep the browser's default styles until the site's own design change. The studio turns Preflight on.
4. **shadcn/ui is code, not a dependency.** Components live in `studio/src/components/ui/` and are linted and type-checked like the rest. The CLI runs through a pinned `npx shadcn@<version>` and is never installed; `shadcn init` is never run, because it would replace `globals.css`. The runtime packages are `@base-ui/react`, `class-variance-authority`, `cn` and `lucide-react`. `tw-animate-css` is a development dependency that adds the menus' and dialogs' enter and leave animations at build time.
5. **Guards instead of trust.** A misspelt class generates no CSS and no error, so `studio/src/components/ui/classes.test.ts` fails on any class the components use that generates nothing, or any CSS variable nothing defines, and the page tests check the colours, contrast, target sizes and reduced motion that matter.

## Consequences

Easier:

- One styling model across both apps, with no component CSS Modules to keep in step with the markup.
- Menus, dialogs, sheets, popovers and toasts arrive with focus handling, keyboard and ARIA from Base UI, tested upstream.
- Adding a shadcn component is one command and a diff to review, and most current component docs and examples apply as written.
- The studio can't drift off its palette: a colour outside it doesn't exist.

Harder:

- **Long class lists** on busy elements. Repeated ones go in a constant or a small component (`PageTitle`, `Message`), not `@apply`.
- **Copied code drifts from upstream.** Updates are deliberate: run the pinned CLI, review the diff, keep the studio's edits.
- **Client JavaScript grew.** Pages with menus and dialogs ship Base UI's code; the studio README records the first-load size for `/`.
- **Two exact-pinned packages per app** must move together on every Tailwind update.
- **The site has no palette yet.** Its few classes use Tailwind's default colours until the site's design change gives it one.

## Revisit when

- The public site gets its design: decide whether it turns Preflight on, adopts the studio's components (which would mean a shared UI package, per ADR-004), or keeps its own small set.
- Base UI or shadcn/ui stops being maintained, or shadcn's Base UI styles fall well behind its default base.
- Tailwind's next major version changes the configuration model or the Turbopack loader.
- The studio needs a component Base UI doesn't have and that is costly to build correctly (a date picker, a data grid): choose it deliberately, and record it here if it becomes part of the standard set.
