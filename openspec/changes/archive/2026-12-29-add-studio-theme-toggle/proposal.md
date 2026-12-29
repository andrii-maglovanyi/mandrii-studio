# Proposal

## Why

The studio follows only the system's light or dark setting. The owner can't pick a theme for the studio alone, for example dark at night with a light system. This is roadmap item 2 in `docs/backlog.md`, the next studio item after the post list.

## What Changes

- **A Theme menu with System (default), Light and Dark.** On a laptop (1024 px and wider) it is a "Theme" item at the bottom of the section rail. Below 1024 px, where there is no rail, it is an icon button at the end of each page's title row. Both show the current choice as an icon (a sun and moon for System, a sun, or a moon), are named "Theme: <choice>", and open the same three-item menu with the current choice ticked (`mockups/theme.png`).
- **The choice is kept in a cookie.** The `theme` cookie holds `light` or `dark` for a year. System is no cookie, so choosing System deletes it.
- **The server renders the chosen theme.** Each page's HTML carries the choice, so the first paint has the right colours, with no flash of the wrong theme and no script needed for it. An unknown cookie value counts as System.
- **Choosing applies at once.** The page switches theme without a reload or a request, and every open menu shows the new choice.
- **System stays live.** While System is chosen, changing the system setting switches an open page right away, as it does today.
- **The backlog's "plain form" wording goes.** JavaScript is allowed where it makes the UI better, and an instant switch in place is better than a form post and a page reload (design.md, Decision 3).

## Out of scope

- Sharing the choice with the public site (`web/`). The site has no dark theme yet. When it gets one, its change decides whether to share the cookie across `mandrii.com` (backlog).
- Syncing other open studio tabs. They pick up the choice on their next load.
- A theme per device or stored with the owner's account (there is no login yet).
- New colours: both palettes stay as they are.
- A bottom navigation bar on phones (it still waits for a second section).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `studio-site`: new requirements for choosing a theme, keeping it in a cookie, rendering it from the first byte and following the system for System. "Studio navigation" changes: the rail gains the Theme item at its foot, and the phone scenario allows the Theme button beside the heading.

## Impact

- `studio/src/app/globals.css`: a `dark` variant that follows the choice, with dark tokens and `color-scheme` keyed to it.
- `studio/src/app/layout.tsx` reads the cookie and marks `<html>`. There is a new client Theme menu, the rail gets its foot item, and `page-title.tsx` gets the phone button. All three page kinds (list, 404, error) get it through `PageTitle`.
- e2e: the colour tests in `studio/e2e/styles.test.ts` and `studio/e2e/components.test.ts` also run with a chosen theme against the opposite system setting. There are new theme tests, and the phone shell test changes.
- `studio/README.md`, `studio/PRODUCT.md` and `docs/backlog.md`.
- No new dependencies: Base UI's radio menu (`src/components/ui/dropdown-menu.tsx`) and Lucide's `Monitor`, `Sun`, `Moon` and `SunMoon` icons are already installed.
- `studio/src/proxy.ts` and the API are unchanged.
