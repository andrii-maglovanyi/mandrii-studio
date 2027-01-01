# studio

The owner's studio: a Next.js 16 app (App Router, React 19) for managing the blog's posts, later at `studio.mandrii.com`. For now it lists posts (search, counts per status, filters, sorting, paging) and creates and edits them (`/posts/new`, `/posts/{id}`). It talks to the API only, with the typed client in [`@mandrii/api-client`](../packages/api-client/README.md). Why Next.js, and why a separate app from the public site: `docs/decisions/ADR-004-nextjs-for-web-and-studio.md`.

The owner signs in with a link sent by email ([Signing in](#signing-in)). The studio runs on this machine, or on the home Wi-Fi with `npm run wifi`, and isn't deployed yet.

Use Node 26 (`.nvmrc`). Run commands from the repo root.

## Run it against the local API

Start the API (see [api/README.md](../api/README.md)), then:

```sh
API_URL=http://127.0.0.1:3000 SITE_URL=http://127.0.0.1:3001 npm run dev -w studio
```

Then open http://127.0.0.1:3002. The `dev` and `start` scripts listen on `127.0.0.1` only (Next listens on every address by default), on port 3002 unless `PORT` says otherwise. Use `127.0.0.1`, not `localhost`, which can resolve to `::1`, where nothing listens.

| Command | What it does |
|---|---|
| `npm run dev -w studio` | Development server on http://127.0.0.1:3002 |
| `npm run build -w studio` | Production build |
| `npm run start -w studio` | Serves the production build (needs `API_URL`) |
| `npm run typecheck -w studio` | `next typegen` (route types and `next-env.d.ts`), then `tsc -p .` |
| `npm test -w studio` | Vitest, then `next build`, then the Playwright page tests |
| `npm run wifi -w studio` | Builds into `.next-wifi`, then serves it over HTTPS to the home Wi-Fi (below) |

## Signing in

Every page needs a session: the owner asks for a link at `/sign-in`, and the API emails it to `OWNER_EMAIL` (see [api/README.md](../api/README.md#configuration) for `OWNER_EMAIL`, `STUDIO_URL` and the Resend variables, all in the repo's `.env`). Run `npm run migrate` once first, so the database has the sign-in tables. Every link starts with `STUDIO_URL`, so it has to match how the studio runs:

| The studio runs with | `STUDIO_URL` in `.env` | Open the studio at |
|---|---|---|
| `npm run dev -w studio` or `npm run start -w studio` (the laptop alone) | `http://127.0.0.1:3002` | http://127.0.0.1:3002 |
| `npm run wifi -w studio` (laptop and phone) | `https://MacBook-Pro.local:3002` | https://MacBook-Pro.local:3002 |

Open the link on the device and in the browser you asked for it from. Mail apps such as Gmail and Outlook may open links in their own built-in browser, whose cookies the studio's tab never sees: choose "Open in Safari" (or your browser) there. The link page asks before it signs in, because mail scanners open links too.

The email account is as strong as the studio's lock: turn on two-factor authentication for the address in `OWNER_EMAIL`.

To end every session and every unused link at once (a lost phone, a forwarded email), from the repo root:

```sh
set -a; . ./.env; set +a; psql "$DATABASE_URL" -c 'DELETE FROM owner_sessions; DELETE FROM sign_in_links;'
```

## On the home Wi-Fi

`npm run wifi -w studio` lets a phone on the same network use the studio. It serves the production build, never the development server, whose own endpoints (such as `/__nextjs_launch-editor`, which opens a file in your editor) answer before any sign-in check. It listens on every address of the Mac, IPv4 and IPv6, over HTTPS only, on port 3002 unless `PORT` says otherwise. It builds first, every time, into `.next-wifi`, so `npm test` rebuilding `.next` doesn't disturb it; there is no hot reload, so stop it (Ctrl+C) and run it again after a change. Use it on your home network only: anyone on the network can reach the sign-in page and the studio's compiled scripts (no data without a session).

**Once: a certificate.** The browser needs HTTPS for the sign-in cookie, and the phone has to trust the certificate. [mkcert](https://github.com/FiloSottile/mkcert) makes a local certificate authority and certificates it signs:

```sh
brew install mkcert
mkcert -install
cd studio && mkdir -p certs && mkcert -cert-file certs/studio.pem -key-file certs/studio-key.pem MacBook-Pro.local localhost 127.0.0.1
```

Use your Mac's own name instead of `MacBook-Pro.local`: `scutil --get LocalHostName` prints it without `.local` (System Settings > General > Sharing > Local hostname). `certs/` is ignored by Git. Make a new certificate when the server says it expired, or when the Mac's name changes.

**Once: trust it on the phone or tablet.** Send `rootCA.pem` from the folder `mkcert -CAROOT` prints (`open "$(mkcert -CAROOT)"` shows it in Finder) to the device. Never share `rootCA-key.pem` from that folder: with it anyone could make certificates your Mac and phone trust.

- iPhone or iPad: AirDrop it, install the profile under Settings > General > VPN & Device Management, then turn on full trust for it under Settings > General > About > Certificate Trust Settings.
- Android: copy it to the phone (Quick Share, Google Drive, a cable), then search Settings for "CA certificate" and install it as a **CA certificate** (not a VPN, app or Wi-Fi certificate). It shows as "mkcert development CA" under Trusted credentials > User. Use Chrome, which trusts certificates you install; Firefox doesn't by default. Android calls the connection "not secure" until it is installed, and Chrome's "Proceed" there is no substitute: close Chrome fully after installing.

It's trusted when the studio opens with no warning. `mkcert -uninstall` removes the trust from the Mac; delete the profile or the credential on the device.

**Each session.** In `.env`, set `STUDIO_URL=https://MacBook-Pro.local:3002`, with the Resend variables and `OWNER_EMAIL`. Start the API (it stays on `127.0.0.1`; the phone only talks to the studio), then the studio with the same name in `STUDIO_HOST`:

```sh
npm run dev -w api
STUDIO_HOST=MacBook-Pro.local API_URL=http://127.0.0.1:3000 SITE_URL=http://127.0.0.1:3001 npm run wifi -w studio
```

- The first time, macOS asks whether `node` may accept incoming network connections: allow it, or the phone can't connect.
- Open https://MacBook-Pro.local:3002 on the Mac as well (Safari and Chrome use the Mac's keychain, where `mkcert -install` put the root; Firefox needs `brew install nss` before `mkcert -install`): a page opened at `localhost` or `127.0.0.1` goes there, so the sign-in cookie lives at one address.
- The server checks its setup before it listens, and says what to fix: the certificate files, their dates and names (`localhost` and `STUDIO_HOST`), `STUDIO_HOST` and `PORT`, mkcert's root in `NODE_EXTRA_CA_CERTS` (the script sets it from `mkcert -CAROOT`), the build, and that nothing else answers on the port, such as `npm run dev -w studio` on 3002.
- Cookies aren't separated by port: any other server on `MacBook-Pro.local` would receive the studio's session cookie. Run no other local server on that name while signed in.

## Tests

- **Unit tests** (Vitest, `src/**/*.test.ts`): reading the list's address and building its links (`src/list/query.ts`), relative and London dates and post names (`src/format/date.ts`), the API calls and row actions (`src/api/posts.ts`, `src/app/actions.ts`), the editor's field rules, Markdown commands, slug following and form input (`src/editor/*.test.ts`), the component classes (`src/components/ui/classes.test.ts`), the server scripts' `-H 127.0.0.1`, and the Wi-Fi script and its server's checks (`scripts/serve-wifi.ts`, with certificates made by `openssl`).
- **Page tests** (Playwright, `e2e/`): the production build in Chromium, on two workers. Tests read their fake API's request log and change its `/actions/` posts, so each worker has its own fake API (`e2e/fake-api.ts`, answering canned pages from `e2e/fixtures.ts`) and four studio servers, started through `npm run start`:

  | | Fake API | Posts | No posts | API can't be reached | `/actions/` posts, `SITE_URL` set |
  |---|---|---|---|---|---|
  | Worker 0 | 4020 | 3200 | 3201 | 3202 | 3203 |
  | Worker 1 | 4021 | 3204 | 3205 | 3206 | 3207 |

  A fifth server per worker, 3210 and 3211, has `STUDIO_HOST=MacBook-Pro.local`, for raw requests that check the Wi-Fi address's redirect.

  `playwright.config.ts` works out each worker's `fakeApi`, `servers` and `baseURL` from `TEST_PARALLEL_INDEX`, because Playwright 1.66.1 loads the config again in each worker. Tests import them from the config as usual. `e2e/isolation.test.ts` runs first, as its own project, and fails if the two workers can see each other's requests, for example after a Playwright upgrade that stops loading the config in each worker. Two workers give most of the gain; each more would add four Next servers. Only two slots have servers, so a run with `--workers=3` or more stops with a message.

  The fake API answers 400 to anything the studio must not send (an unknown or repeated parameter, an empty value, `limit`), so a passing test proves the studio's request. To check the page while an action waits, a test holds the API's answers (`POST /actions/__hold`) and releases them (`POST /actions/__release`); `__list-hold` and `__list-release` do the same for the post list. Release answers them one at a time, in arrival order; `__reset` closes held requests without handling them. A test that holds also releases in `afterEach`. Two tests wait a set time on purpose: the one for the studio's real 8 s API timeout ("a delete the API never answers"), and "Posts does nothing while a new post is created", which waits 500 ms because a click the guard swallows gives nothing else to wait for. Editor tests wait for the editor to hydrate (`e2e/hydration.ts`) before typing: text typed into the server-rendered field lands in front of its text. JavaScript is on; one test turns it off to check that the status links, tag links and paging still work without it.

`e2e/wifi.test.ts` builds into `test-results/wifi-build` and spawns the Wi-Fi server itself on 3208, with a throwaway certificate and `STUDIO_CERTS_DIR` pointing at it (never `certs/`), and starts it again on 3209 to check that it refuses a taken port.

Install the browser once: `npx playwright install chromium`. Free ports 4020-4021 and 3200-3211 first. To rerun one page test file after a build (the isolation probe runs first, about 4 s):

```sh
npm run build -w studio
npx -w studio playwright test e2e/list.test.ts
```

## Styles

Tailwind CSS v4, built by its Turbopack loader (`next.config.ts`). The theme is in `src/app/globals.css`:

- **Colours** use shadcn/ui's names (`background`, `foreground`, `muted`, `muted-foreground`, `border`, `primary`, `ring`, plus `draft` and `published` for the status words). Dark values follow the Theme choice: the custom `dark` variant applies under `data-theme="dark"` on `<html>`, or on a dark system while System is chosen (no attribute). Write dark styles with `dark:` or in the token block under `@variant dark`, never in a bare `@media (prefers-color-scheme: dark)`, which would ignore the choice. Tailwind's default palette is switched off, so only these colours exist: write `text-muted-foreground`, not `text-gray-600`. A misspelt class generates nothing and no error, so check the page.
- **Fonts:** `--font-sans` keeps the studio's system stack with `system-ui` first (Tailwind 4.3's default omits it).
- **Everything else** is Tailwind's default scale: spacing, type sizes, radius, and `sm` (40rem) for the phone-width rules (`max-sm:`, below 640 px). The few sizes off that scale have names in `@theme`: `text-meta`, `text-control`, `text-sheet-title`, `text-page-title`, `rounded-tile` and `rounded-sheet`. Use them rather than an arbitrary `text-[…]` or `rounded-[…]`; `src/app/sizes.test.ts` fails on one in `src/app`.
- **Touch screens**: phones get 44 px targets below 1024 px; from 1024 px a coarse pointer (a tablet in landscape) gets them through `pointer-coarse:` classes, and a mouse keeps the compact sizes.
- **Base layer:** Tailwind's reset (Preflight) is on; `@layer base` puts back underlined links in the primary colour, the focus outline, the browser's tap highlight and tabular numbers.
- Repeated class lists live in a constant or a small component (`PageTitle`, `Message`), not `@apply`.

## Components

Menus, dialogs, sheets and popovers come from [shadcn/ui](https://ui.shadcn.com) on [Base UI](https://base-ui.com) (style `base-nova`, `components.json`). shadcn isn't a package: its CLI copies each component into `src/components/ui/`, and the studio owns that code from then on (it is linted and type-checked like the rest, so props are `Readonly`). Icons are [Lucide](https://lucide.dev) (`lucide-react`). Why Tailwind and shadcn/ui on Base UI: `docs/decisions/ADR-006-tailwind-and-shadcn-for-studio-ui.md`.

- Add a component with a pinned CLI version, then review the diff: `npx shadcn@4.24.1 add <name>` from `studio/`. The CLI must not rewrite `globals.css`; revert it if it does.
- Update one the same way with `--overwrite`, and keep the studio's edits (the `Readonly` props).
- `src/components/ui/classes.test.ts` builds every class the components use with `globals.css` and fails on any that generates nothing, such as a colour the theme lacks, and on CSS variables nobody defines.
- The list page's first-load JavaScript (`.next/diagnostics/route-bundle-stats.json`, `firstLoadUncompressedJsBytes` for `/`, uncompressed): 467,207 bytes before upgrade-studio-post-list, 690,518 after it (+223,311: Base UI's menu, dialog, sheet and popover, the icons, and the list's client code). After add-studio-post-editor, measured the same way: the list 732,895 bytes, the editor (`/posts/new` and `/posts/[id]`) 764,033. The preview's Markdown renderer (`react-markdown`, `remark-gfm`, through `@mandrii/post-markdown`) isn't part of that: it is its own chunk, 153,354 bytes, loaded the first time Preview opens.

`e2e/styles.test.ts` guards the styles the studio relies on: 44 px touch targets, link colour and underline, the focus outline, the status badges, status tabs, table header and hovered rows in light and dark (System on each system setting, and each chosen theme against the opposite one, `e2e/theme-setups.ts`), `color-scheme`, a theme change while the page is open, the `system-ui` font, the tap highlight, no bullets in the post list, and the page width.

## Behaviour worth knowing

- Every page load asks the API again; nothing is cached, so an edit shows at once.
- Account menu (the rail's foot from 1024 px, the end of the title row below; `src/app/account-menu.tsx`): Theme offers System, Light and Dark, and Sign out ends the session in the API, expires the cookie and opens `/sign-in?signed-out=1`. In the editor with unsaved changes, Sign out asks first, like a link. Light and Dark are kept in the `theme` cookie (`Path=/`, one year, `SameSite=Lax`, `Secure` over HTTPS); System is no cookie, so picking it deletes the cookie. The layout reads the cookie and renders `data-theme` on `<html>`, so the first paint has the right colours; an unknown value counts as System. Picking applies at once, with no request. With System, the page follows the system setting live, through CSS alone.
- The list sends the API only the choices that differ from its defaults, and never `limit`: a page holds the API's 20 posts. The counts beside All, Drafts and Published come from `GET /studio/posts/counts` with the same tag and search (never the status), so each count says what its link shows.
- Search: the field updates the list 300 ms after typing stops, with `router.replace`, so typing adds no history entries; Enter searches at once. `q` is trimmed, and a blank one is left out (the API answers 400 to it). In the address, a `q` over 100 characters (counted by code point, as the API counts) or with NUL gets "This link isn't valid." A search with no results says so, naming it, with "Clear search".
- Layout: the section rail from 1024 px, the status panel from 1280 px (tabs below that), the table from 1024 px when the list is wide enough for it, compact rows otherwise. "Wide enough" is a container query on `<main>` (`@container/main`, 39 rem), so larger text gets the compact rows instead of a squeezed table. On a laptop the search field fills the toolbar row up to the tag chip; on a phone the tag chip has a row of its own. At larger text the status tabs scroll in their own row and the search and sort button wrap. Each post shows one date: a published post its publication, a draft its last update ("Updated 2 hours ago"). Dates are relative ("3 hours ago", the date from 7 days), with the exact London time in their accessible text and on hover; one `now` per request computes them on the server.
- A link with a value the API wouldn't accept says "This link isn't valid." without calling the API. A page link the API rejects (a cursor from another query) says "This page link no longer works." with a "First page" link that keeps the filters.
- A post's title links to its editor (`/posts/{id}`), and "New post" opens `/posts/new`. A post without a title is listed by its date (a published post's publication, a draft's creation, also when it was once published) in italics and muted, followed by its slug; screen readers hear "Untitled:" first.
- Row actions: each post's "…" opens a menu (a bottom sheet on a phone, with the exact dates and tags) with View on site (published posts, when `SITE_URL` is set), Publish or Unpublish, and Delete. Each asks first in a dialog that names the post and says what changes, with Cancel focused. The row changes at once (`useOptimistic`) and is busy until the API answers; the Server Actions in `src/app/actions.ts` then call `refresh()`, so the list and counts are read again in the same response and Back doesn't show the old list. Results show as toasts (Base UI's Toast, `src/components/ui/toast.tsx`): bottom right from 1024 px, along the bottom edge below it, three at most, and nothing on the page moves. A success goes after five seconds, paused while the toasts are hovered or focused (F6 reaches them); a failure puts the row back, names the post, is announced urgently and stays until dismissed. A later result for the same post replaces its toast. Nothing the API writes reaches the page.
- Editor (`src/editor/`): one page for a new post and an existing one. A new post is created by its first save (Save or Cmd/Ctrl+S), then the address becomes `/posts/{id}` with `router.replace`. There is no autosave: the header says "Unsaved changes" when the fields differ from what the API holds. The body is a Markdown textarea with a formatting toolbar (one tab stop, arrow keys between buttons), and Preview renders it with the site's own renderer (`@mandrii/post-markdown`). The slug follows the title until it is edited; a new post's slug is only a preview and the API makes it. A post has at most 5 tags, and a name typed but not yet added is added by Save. Save is always the header's last button; on a phone Publish or Unpublish is in the status row under it. Publish and Unpublish check the fields first, then ask, as in the list, and save unsaved changes before. With unsaved changes, the studio's links ask "Leave without saving?" (a link followed during a save waits for it) and the browser asks before a reload or close; the browser's Back can't be asked about. The Server Actions call `refresh()` after a change, so the list is current when you go back to it, and the editor's Posts link returns to the list address you came from (kept in `sessionStorage`).
- `SITE_URL` is the public site's address for View on site (`http://127.0.0.1:3001` locally, as in the command above). Without it the menu leaves View on site out.
- Requests whose `Host` isn't `127.0.0.1`, `localhost` or `STUDIO_HOST` get 421 (`src/proxy.ts`), so a web page can't reach the studio through DNS rebinding. Deploying the studio needs that check set to its real host name.
- The 404 and error pages have the right status code in the first response, but their text appears only after the page's JavaScript runs (Next sends it in the React payload), as on the public site.
