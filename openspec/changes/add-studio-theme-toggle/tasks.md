# Tasks

Every studio e2e run, mutation checks included, starts with `npm run build -w studio` and frees ports 4020 and 3200-3203 first.

## 1. The server renders the chosen theme

- [x] 1.1 The first response carries the choice (design.md §1). Start red with:
  - unit tests in `src/theme/choice.test.ts` for a pure `parseTheme(value)`: `light`, `dark`, missing, `blue`, `Dark` and empty. Start them red with a stub that always returns `system`;
  - response-level checks in a new `e2e/first-response.test.ts`. Each one reads the raw HTML of a request sent with a `Cookie` header and checks the opening `<html>` tag, so no script can have corrected it:
    - `/` with `theme=dark` has `data-theme="dark"`;
    - `/` with `theme=light` has `data-theme="light"`;
    - `/` with `theme=blue` has no `data-theme`;
    - the 404 response with `theme=dark` has `data-theme="dark"`;
    - the unreachable-API server's 500 response with `theme=light` has `data-theme="light"`.

  Then make them pass: `layout.tsx` reads the cookie with `cookies()`, through `parseTheme`, and sets `data-theme`.
- [x] 1.2 Colours follow the attribute (design.md §2, §6). Start red in `e2e/styles.test.ts`. Its colour tests run over four setups: system light, system dark, cookie `dark` with a light system, and cookie `light` with a dark system (`context.addCookies`). The two forced setups must fail on a colour assertion. Add:
  - a JavaScript-off test (cookie `dark`, light system: dark colours and `color-scheme: dark`);
  - the 404 page and the error page (the unreachable-API server), each with the cookie `dark` and a light system: dark colours;
  - an unknown value test (`theme=blue`, dark system: dark colours, `color-scheme: light dark`);
  - a "chosen theme ignores the system" test (cookie `light`, then `page.emulateMedia({ colorScheme: 'dark' })`: stays light).

  Then make them pass: `globals.css` gets the `dark` custom variant, the dark tokens under `@variant dark`, and `color-scheme` per attribute.

  The "System setting changes" test (no cookie, `emulateMedia` light then dark: turns dark without a reload) passes before this work, so prove it can fail by removing the media branch of the variant.

  Prove each guard red on its own:
  - drop the `[data-theme='dark']` branch;
  - drop `:not([data-theme='light'])`;
  - drop the `color-scheme` rule.

  Update the README's theme paragraph: dark values follow the Theme choice; write `dark:` or the token block, never a bare `prefers-color-scheme` query.
- [x] 1.3 shadcn `dark:` classes follow the choice. Start in `e2e/components.test.ts`: its menu, dialog, badge and sheet colour tests run over the same four setups. If they pass already because of 1.2, prove them able to fail by changing one component's `dark:` colour class to `[@media(prefers-color-scheme:dark)]:` (the forced setups go red). Verify that `src/components/ui/classes.test.ts` still passes with the custom variant.

## 2. The Theme menu

- [x] 2.1 Rail Theme item, current choice shown (design.md §4, §5). Start red with `e2e/theme.test.ts` at 1280 px:
  - a button named "Theme: System" sits at the bottom of the rail, outside the "Studio" navigation;
  - its menu lists System, Light, Dark as `menuitemradio` with System checked;
  - with the cookie `dark`, the button is named "Theme: Dark".

  Update the rail scenario in `e2e/shell.test.ts`. Build a `ThemeProvider` seeded by the layout, and a `ThemeMenu` (rail variant) on `DropdownMenuRadioGroup` with Lucide `Monitor`, `Sun` and `Moon`.
- [x] 2.2 Picking applies at once and is kept (design.md §3, §7). Start red with these tests.

  Unit tests in `src/theme/choice.test.ts` for a pure `themeCookie(choice, protocol)`, started red with a stub that returns an empty string:
  - `dark` over `http:` gives `theme=dark; Path=/; Max-Age=31536000; SameSite=Lax`, with no `Secure`;
  - `light` over `https:` gives the same plus `; Secure`;
  - `system` gives a deleting cookie (`theme=; Path=/; Max-Age=0; SameSite=Lax`), with `Secure` over `https:`.

  Prove the HTTPS test can fail by removing the `Secure` branch.

  In `e2e/theme.test.ts`:
  - picking Dark on a light system turns the page dark, and the button is then "Theme: Dark". Once the page has settled (`waitForLoadState('networkidle')`), record every request to the studio's origin with `page.on('request')`, whatever its type. Picking a theme must add none;
  - the browser's cookie is `theme=dark`, path `/`, `sameSite: 'Lax'`, expiring 365 days from now (±1 day), not `Secure` over HTTP;
  - picking Light, then reloading, keeps it light;
  - picking System deletes the cookie and follows the system;
  - Escape closes the menu with focus back on its button and nothing changed.

  Then implement the pick handler with `themeCookie`. Prove the no-request assertion can fail twice, each mutation on its own: an ordinary same-origin `fetch('/')` in the handler, then `router.refresh()`.
- [ ] 2.3 The phone and tablet button (design.md §5). Start red with `e2e/theme.test.ts` at 375 px:
  - the "Theme: System" button is at the end of the "Posts" heading's row and is at least 44 by 44 px;
  - the menu's items are at least 44 px tall;
  - picking Dark updates the button;
  - the 404 page and the error page (the unreachable-API server) show the button.

  Update the phone scenario in `e2e/shell.test.ts` (the heading stays at the top, and the Theme button is the only control beside it). Add the `lg:hidden` icon trigger to `PageTitle`.

  Guard the breakpoint: at 1023, 1024 and 1280 px exactly one Theme button is visible. At 1023 px it is the title-row button; at 1024 and 1280 px it is the rail's. Prove this red by moving the trigger's `lg:hidden` to `xl:hidden` (two buttons visible at 1024 px).
- [ ] 2.4 Docs for the menu. Verify each by reading the changed text:
  - `studio/README.md`: the Theme menu, the cookie and its attributes, and that System is no cookie;
  - `studio/PRODUCT.md`: Capabilities lists the Theme choice;
  - `docs/backlog.md`: roadmap item 2 is removed as done, and a line is added for deciding whether `web/` shares the cookie across `mandrii.com` when the site gets its dark theme.

## 3. Final checks

- [ ] 3.1 Run the Impeccable detector on `/` and the 404 page at 1280 and 375 px, in light and dark, with the menu open and closed, and fix what it flags. Take screenshots against the real API at the same widths.

  Compare only the Theme trigger and menu with `mockups/theme.png`: placement, icon, label, spacing, tick and states. The mockup simplifies the list, so for the rest check that the toolbar, status controls and table are unchanged from `main`.
- [ ] 3.2 Discoverability check. Spawn a fresh, zero-context reviewer with only the studio's address, working on the real build at 1280 and 375 px. Ask them to switch the studio to dark and then back to following the system, without saying where the control is. Record how they found it, and any hesitation. Fix only real findings about finding or using the control; this is not a broad design critique.
- [ ] 3.3 From the repo root, run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate add-studio-theme-toggle --strict`. All must pass, with the output recorded in the report.

## Workflow follow-up

- `requesting-code-review` on the branch's commits, specs included.
- `openspec-archive-change`, then `finishing-a-development-branch` (push `change/add-studio-theme-toggle`, open the PR).
