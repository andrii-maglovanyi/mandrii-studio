# Impeccable audit: owner sign-in (task 5.2)

Pages: `/sign-in` (form, sending, "Check your email" with a long address, a failed send, the 429, an address only the API refuses, `?ended=1`, `?signed-out=1`), `/sign-in/link` (ready, signing in, link expired, a failed sign-in), the Account menu on the list (open, and signing out while the API holds the answer), and the signed-out toast in the editor. Widths 1280, 1024, 375 and 320 px, light and dark, and 375 px at 200% text: 63 screenshots in this folder, named `<state>-<width>[-200]-<scheme>.png`. Run against the production build (`next build`, `npm run start` on 127.0.0.1:3231) with the e2e fake API on 4031, and compared with `../mockups/`.

## Audit health score

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 4 | Fixed in this change: the sign-in buttons' label was 3.56:1 (P1) |
| 2 | Performance | 4 | -- (no new dependency; the sign-in pages load only the studio's own chunks) |
| 3 | Theming | 4 | -- (every colour is a token; dark uses the primary with a dark label) |
| 4 | Responsive design | 4 | Fixed in this change: the open Account menu scrolled sideways at 200% text (P1) |
| 5 | Implementation integrity | 3 | Signing out shows no visible pending state (P3); two one-word last lines (P3) |
| **Total** | | **19/20** | **Excellent** |

## Implementation integrity verdict

Pass. The sign-in pages stay in the studio's world: the "M" mark, one narrow column with no card, the studio's tokens, its live-region and focus rules, and Base UI for the menu and toast. They match the mockups chosen in explore (`form-*`, `sent-phone-light.png`, `link-phone-light.png`, `link-expired-phone-dark.png`, `account-rail-light.png`, `account-phone-dark.png`, `toast-laptop-light.png`), with one intended difference: the two full-width buttons now use the primary colours (white on `#c2410c` in light, `#18181b` on `#fb923c` in dark), as the editor's Save and the laptop's New post do, instead of white on the bright `#ea580c` the mockups show. The bright orange stays where only an icon sits on it (the rail tile, the phone's "+").

## Executive summary

- Score: 19/20 (Excellent).
- Issues: P0 0, P1 2 (both fixed in this change, test first), P2 0, P3 2 (in `docs/backlog.md`).
- Next step: the zero-context usability review (task 5.3).

## Detector

- Source: `impeccable detect --json` over the 15 UI files this change added or changed (`git diff --name-only main...HEAD`, `*.tsx` and `*.css` under `studio/src`; every change is committed, so `--changed` would scan nothing) returned `[]`.
- Rendered: `/sign-in`, `/sign-in?ended=1`, `/sign-in?signed-out=1` and `/sign-in/link` at 1280x800, 1024x768, 375x812 and 320x640 (16 scans). Before the fix, 12 scans reported `low-contrast` on the form's button (3.6:1, white on `#ea580c`); after it none do. The remaining findings are the two `straggler` P3s below. The link page's button is disabled until its script runs, so the scan never measured it; the page test below does.

## Findings

### [P1, fixed] The sign-in buttons' label was 3.56:1

- Location: `studio/src/app/sign-in/sign-in-form.tsx` ("Email me a sign-in link") and `studio/src/app/sign-in/link/link-form.tsx` ("Sign in"), `bg-accent-fill text-accent-fill-foreground`.
- Category: Accessibility. WCAG 2.2 SC 1.4.3: a 16 px semibold label needs 4.5:1; white on `#ea580c` is 3.56:1 in both themes. upgrade-studio-post-list design.md had already ruled that the bright orange carries only icons for this reason.
- Fix: the primary colours, `bg-primary text-primary-foreground hover:bg-primary/80`: 5.18:1 in light, 7.83:1 in dark.
- Test first: `e2e/sign-in.test.ts` and `e2e/sign-in-link.test.ts` check the label's contrast in all four theme setups (System on a light and a dark system, each choice against the opposite system). All 8 failed at 3.5595 before the fix and pass after it. The styled-page check in `sign-in.test.ts` now expects `#c2410c`.

### [P1, fixed] The open Account menu scrolled the phone sideways at 200% text

- Location: `studio/src/app/account-menu.tsx`, the menu's `min-w-52`.
- Category: Responsive. This change raised the menu's minimum from 11.5 rem (the Theme menu's) to 13 rem. At 200% text that is 416 px, so on a 375 px screen the menu ended at 420 px and the page scrolled sideways while it was open (WCAG 2.2 SC 1.4.4; the studio's spec keeps the list from scrolling sideways at 200%).
- Fix: `min-w-[min(13rem,var(--available-width))]`. A `max-width` wouldn't do, because CSS lets `min-width` win. Base UI's positioner sets `--available-width`.
- Test first: `e2e/text-size.test.ts` "the open Account menu fits the screen: nothing scrolls sideways and Sign out is in view" failed with the menu's right edge at 419.95 px and passes after the fix (`account-375-200-light.png`).

### [P3] Signing out shows no visible pending state

- Location: `studio/src/app/account-menu.tsx`.
- Category: Implementation integrity.
- Impact: while the API holds the sign-out, the Account button is `aria-busy` and named "Account, signing out…", and a second choice is ignored, as specified. On screen it looks unchanged (`signing-out-375-light.png`), so a sighted owner on a slow network sees nothing happen for up to the 2 s timeout.
- Recommendation: a spinner or dimmed icon on the busy Account button.
- Suggested command: `$impeccable harden`.

### [P3] One-word last lines

- Location: the link page's "This sign-in link has expired or was already used." (375 px and wider) and the sign-in page's "We'll email you a link that signs you in." at 320 px.
- Category: Implementation integrity (typography).
- Impact: a lone word ("used.", "in.") under the line. Cosmetic.
- Recommendation: `text-wrap: pretty` on the pages' explanatory paragraphs.
- Suggested command: `$impeccable typeset`.

## Patterns and systemic issues

- Bright orange behind text: the rule from upgrade-studio-post-list (bright orange behind icons only) wasn't applied to the new buttons. Now `accent-fill` fills only what holds an icon (the rail tile, the phone's New post) and underlines the current tab (status tabs, Write and Preview); no text sits on it.
- Sizes in rem set as minimums grow with text: the menu's was the only one this change added.

## Positive findings

- Every state places focus and announces itself from a live region that is already on the page: "Check your email" on its heading, a failure back in the field, "Link expired" on its heading.
- The long address wraps inside the column at 320 px (`sent-320-light.png`), and nothing else scrolls sideways at 320 px or at 200% text (`*-375-200-light.png` are all 375 px wide).
- The signed-out toast keeps the editor's text and offers "Sign in" in a new tab with an external-link icon, at 44 px on a phone (`toast-375-*.png`), and the 429 says how long to wait (`rate-limited-*.png`).
- Light and dark keep the same structure: the studio's tokens, with no fixed colours.

## Recommended actions

1. **[P3] `$impeccable harden`**: a visible pending state on the Account button while signing out.
2. **[P3] `$impeccable typeset`**: `text-wrap: pretty` on the sign-in pages' paragraphs.
3. **`$impeccable polish`**, after those.
