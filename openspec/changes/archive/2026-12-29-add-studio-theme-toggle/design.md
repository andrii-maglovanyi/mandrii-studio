# Design

## Context

- `studio/src/app/globals.css` puts the light tokens in `@theme` and overrides them for dark inside `@media (prefers-color-scheme: dark) { :root { … } }`. `:root` has `color-scheme: light dark`.
- The shadcn/ui components in `src/components/ui` use Tailwind's `dark:` variant (badge, button, dropdown-menu, input). In Tailwind v4, `dark:` follows `prefers-color-scheme` by default, so it has to follow the choice as well as the tokens.
- `layout.tsx` renders `<html lang="en">`. Every page renders per request (each reads `searchParams` or is an error page), so reading a cookie in the layout costs no caching.
- `PageTitle` (`page-title.tsx`) is the `h1` of all three page kinds: the list, the 404 page and the error page. The error page is a Client Component.
- The rail (`rail.tsx`) is a flex column, hidden below 1024 px. Phones and tablets have no header bar.
- The e2e colour tests (`e2e/styles.test.ts`, `e2e/components.test.ts`) switch themes only with Playwright's `colorScheme`.

## Shape brief (Impeccable)

1. **Job and audience:** the owner, alone, on a laptop or phone, sometimes at night. They want the studio light or dark regardless of the system setting, and then never think about it again.
2. **Outcome:** one choice, made in two clicks, remembered on this browser, and correct from the first paint on every later visit.
3. **Direction:** inside the established studio look (slate light, zinc dark, one orange accent). Nothing new is invented. It is a standard icon trigger plus a radio menu, as Linear, GitHub and Vercel's dashboards do it. The mockup was approved: `mockups/theme.png` (source `mockups/theme.html`).
4. **Scope:** one control in two places by width. No settings page, no animation of the switch.
5. **States:** System (default, no cookie), Light, Dark. The menu is open or closed. An unknown cookie value counts as System.
6. **Layout:**
   - Laptop: a "Theme" rail item at the rail's foot, styled like the section items but never orange (it isn't a place). Its menu opens to the right, aligned to the item's bottom.
   - Below 1024 px: a 44 px ghost icon button at the end of the title row. Its menu drops below, aligned to the end, with 44 px items.
   - The trigger icon is the current choice: a sun and moon for System, a sun for Light, a moon for Dark. The menu has a "Theme" label, then System (a monitor), Light and Dark with an icon each and a tick on the current one. The mockup shows a monitor on the trigger for System. The discoverability check (task 3.2) read a bare monitor as "desktop view", so the trigger uses Lucide's `SunMoon` instead, and the menu item keeps the monitor.
   - The phone's 44 px button reaches into the title row's margins (`-my-2`), so the row stays as tall as the heading and the page doesn't move down (found in task 3.1).
7. **Constraints:** names like "Theme: Dark" include the visible "Theme" label (WCAG 2.5.3). Focus returns to the trigger on close (Base UI's default). Reduced motion already removes the menu's animation.

## Goals / Non-Goals

**Goals:** no flash of the wrong theme, no new dependency, and one place in the CSS that decides "is it dark".

**Non-Goals:** syncing open tabs, a theme transition animation, and sharing the cookie with `web/` (proposal, Out of scope).

## Decisions

### 1. Cookie read by the server, not localStorage plus an inline script

The root layout reads `theme` with `cookies()` from `next/headers`. It renders `<html data-theme="light">` or `<html data-theme="dark">`, and no attribute for System. The first byte already carries the theme, so the browser paints the right colours before any script runs.

The error page is the exception. When a page throws while rendering, Next sends an empty error shell (`<html id="__next_error__">`, with no stylesheet and no content), and React draws the layout and `error.tsx` from the payload. Nothing is painted before that script runs, so there is no wrong theme to flash. The payload's layout carries `data-theme`, and the tests check that and the error page's colours (found during apply).

Alternatives:
- **localStorage with a blocking inline script in `<head>` (how `next-themes` works).** The server can't see localStorage, so the HTML is always "unknown" and a script must patch `<html>` before paint. That needs `suppressHydrationWarning`, and it flashes when the script is late or blocked.
- **The `next-themes` package.** It is a new dependency built on that same approach. It isn't needed, because the cookie route takes about 30 lines.

### 2. One `dark` variant for tokens and components

In `globals.css`:

```css
@custom-variant dark {
  &:where([data-theme='dark'], [data-theme='dark'] *) { @slot; }
  @media (prefers-color-scheme: dark) {
    &:where(:root:not([data-theme='light']), :root:not([data-theme='light']) *) { @slot; }
  }
}
```

The dark token block moves from `@media (prefers-color-scheme: dark) { :root { … } }` to `:root { @variant dark { … } }`. One block, then, decides dark for both the tokens and every `dark:` class. `color-scheme` stays `light dark` on `:root`, and becomes `light` or `dark` under `[data-theme]`, so native controls and scrollbars match.

A data attribute holds the three states plainly: `light`, `dark`, or absent. shadcn's usual `class="dark"` needs a second class for "forced light" to beat a dark system setting.

### 3. JavaScript menu, not a form

The menu is a Client Component built on the existing `DropdownMenu` with `DropdownMenuRadioGroup`. Picking a choice does three things:
- sets or removes `document.documentElement.dataset.theme`;
- writes or deletes the cookie with `document.cookie`;
- updates a small React context, so every Theme button shows the new icon.

The switch is instant and makes no request. The page keeps its scroll, its search field contents and its focus.

Alternatives:
- **A plain form posting to a Server Action.** It works without JavaScript, but there's no such requirement. It costs a round trip and an RSC re-render for a colour change, and a form needs its own radio or submit UI instead of the menu.
- **A Server Action called from the menu (`cookies().set`).** It has the same round trip and keeps the cookie logic on the server for no gain. The cookie holds nothing secret.
- **The Cookie Store API (`cookieStore.set`).** It is async and Baseline since 2025. Browsers differ on its `Secure` handling over plain HTTP on 127.0.0.1, which is how the studio runs today. `document.cookie` is one synchronous line that behaves the same everywhere.

### 4. Shared state through a context seeded by the server

`layout.tsx` passes the parsed choice (`'system' | 'light' | 'dark'`, a plain string, so it can cross to a Client Component) to a `ThemeProvider` around the body. Both buttons read it. The state starts from the server's value, so the first client render matches the HTML and there is no hydration mismatch. Reading the DOM attribute on mount would mismatch.

The layout also re-renders when Server Actions call `router.refresh` after a row action. The cookie is already updated by then, so the server renders the same attribute the client set. When the cookie changed in another tab, the refresh renders that tab's choice instead. The provider then takes the server's new value (React's "adjusting state when a prop changes"), so the button always matches the page's colours (found in the code review).

### 5. Placement in code

- **Rail:** a foot item after `<nav>`, pushed down with `mt-auto`, outside the "Studio" navigation landmark, so the nav still holds only section links.
- **Phone and tablet:** `PageTitle` becomes a flex row of the `h1` and a `lg:hidden` icon trigger, so the list, 404 and error pages all get it with no per-page code.

Each is one `ThemeMenu` with a `variant` (rail or icon) that sets the trigger's look and the menu's side and alignment.

### 6. System stays live with CSS alone

With no `data-theme`, the media-query branch of the variant applies. The browser reapplies it when the system setting changes, so no `matchMedia` listener is needed.

### 7. Cookie attributes

`theme=light|dark; Path=/; Max-Age=31536000; SameSite=Lax`, plus `; Secure` when `location.protocol` is `https:`.

- **One year:** Chrome caps cookie lifetime at 400 days.
- **Not `HttpOnly`:** the browser writes the cookie, and it carries no secret.
- **Host-only (no `Domain`):** the site doesn't share it yet. Cookies ignore the port, so locally `web/` on 127.0.0.1 also receives it, but it never reads it.

The server accepts only `light` or `dark`. Anything else is System.

Both rules live as pure functions in `src/theme/choice.ts`, so unit tests cover them without a browser or an HTTPS server:
- `parseTheme(value)`, used by the layout;
- `themeCookie(choice, protocol)`, the string the menu assigns to `document.cookie`. It covers HTTPS too, which the e2e servers (plain HTTP) can't exercise.

### 8. Tests

- **Colour tests:** in `styles.test.ts` and `components.test.ts` they run over four setups: system light, system dark, cookie `dark` with a light system, and cookie `light` with a dark system. The cookie is set with `context.addCookies`. The forced cases fail today, because the CSS ignores the cookie, and that is the red.
- **First response:**
  - response-level checks read the raw HTML of `/`, the 404 page and the unreachable-API 500 page, each requested with a `Cookie` header, and assert the opening `<html>` tag's `data-theme`, so no script can have corrected it;
  - a JavaScript-off context (`javaScriptEnabled: false`) with the cookie shows the forced colours and `color-scheme`.
- **No request:** after the page settles, the pick test records every request to the studio's origin, of any type, with `page.on('request')`, and expects none. Two separate mutations prove it: a plain same-origin `fetch`, and `router.refresh()`.
- **Breakpoint:** at 1023, 1024 and 1280 px exactly one Theme button is visible, the right one for the width.
- **Live System:** `page.emulateMedia({ colorScheme })` while the page stays open.
- Studio e2e runs against the prebuilt `.next`, so every run, mutation checks included, starts with `npm run build -w studio`.

### 9. Found during verification: borders default to the hairline

In Tailwind 4 a border with no colour class takes the text colour (Preflight sets only `border: 0 solid`). That drew a near-white line along the top of the dark phone sheet. A base rule now gives every border the theme's `--color-border` by default, as shadcn's own setup does. A test checks the sheet's top edge in all four theme setups.

## Risks / Trade-offs

- [Cookies blocked in the browser] → The switch still applies to the open page, and the next load falls back to System. Acceptable for one owner.
- [Other open tabs keep the old theme] → They update on their next load (out of scope).
- [Elements with colour transitions animate during the switch] → They are short hover transitions on a few controls, so this is accepted. Reduced motion already sets transitions to 0 s.
- [Someone puts a dark override back in a bare `@media (prefers-color-scheme: dark)`] → It would ignore the choice. The forced-theme colour tests catch that for every colour they check, and the README says to use `dark:` or the token block.

## Migration Plan

No migration: with no cookie the studio behaves exactly as today (System). Rollback is reverting the change. A leftover `theme` cookie is harmless.
