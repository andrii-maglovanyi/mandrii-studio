# ADR-004: Use Next.js for the public site and the studio, as two apps

- Status: Accepted
- Date: 2026-12-28, in the add-web-app change. Its design (`openspec/changes/archive/2026-12-28-add-web-app/design.md`) has the details of the first app.

## Context

The blog needs two front ends:

- **The public site** at `mandrii.com`: the post list and post pages, later the contact page. Anyone reads it, including search engines and the link-preview crawlers of Telegram, Facebook, Threads and Substack, where posts will be shared.
- **The studio** at `studio.mandrii.com`: the owner writes, edits, publishes and manages posts there. Only the owner uses it, after logging in. Login doesn't exist yet; the studio isn't deployed until it does.

The constraints that shape the choice:

- Solo developer and a learning project: one way of building UI is easier to learn and maintain than two.
- React is the preferred UI library.
- Link previews and search need the post's text and meta tags in the first HTML response. Most preview crawlers don't run JavaScript.
- One cheap production host, not chosen yet (likely a small VPS running Docker Compose). Nothing that requires a particular hosting platform.
- Services talk only through contracts: the front ends use the API described by `api/openapi.yaml`, never its database.

## Options considered

- **Next.js** (16.5): React with server rendering, file-based routing, cached `fetch` with time-based and on-demand revalidation. Widely used, with a mature React ecosystem. Self-hosts as a Node server (`output: 'standalone'`). Its server components and caching rules take time to learn, and some features work best on Vercel.
- **React Router** (8, formerly Remix): React with server rendering and web-standard loaders and actions; a different loader/action model, simpler than server components.
- **Astro** (7): ships almost no JavaScript, React only as islands. A strong fit for content sites, but a second model next to React for the studio.
- **A client-only React app** (Vite): simplest for the studio, but the public site would send empty HTML, so previews and search would need prerendering or a separate meta-tag service.

And for the structure:

- **One Next.js app for both domains**, routing by host in a proxy (middleware): no duplication, but the studio's pages exist in the public deploy and a mistake in the host check would show them on `mandrii.com`; a studio change redeploys the public site.
- **Two Next.js apps**, `web/` and `studio/`, built and deployed on their own.

## Decision

Both front ends use Next.js, as two separate apps in this repository: `web/` for `mandrii.com` and `studio/` for `studio.mandrii.com`. We chose Next.js over React Router because of its mature ecosystem and because its cached `fetch` covers the blog's freshness needs without extra parts; over Astro and a client-only app because the studio and the site should share one model, and the site needs server-rendered HTML. We chose two apps over one so the studio is separate from the public site by construction, and can stay offline until login exists while the blog is live.

- Both apps call only the API described by `api/openapi.yaml`, through a typed client generated from it.
- The API will be the authentication boundary. Its owner routes were unauthenticated when this was decided (`api/openapi.yaml` said so), so the studio is not deployed publicly until the API enforces login (it does since add-owner-login; see Consequences). The studio may redirect a signed-out visitor to its login page, but that is a convenience, not the security boundary.
- Code is shared through workspace packages only once there is real duplication. The generated API client starts inside `web/` and moves to a package when `studio/` needs it; a shared UI package waits until both apps actually share components.
- `studio/` is created in its own change.

## Consequences

Easier:

- Successful post pages arrive as complete HTML with their meta tags in `<head>` (with `htmlLimitedBots` set for every user agent, since Next otherwise streams metadata to crawlers it doesn't recognise), so link previews and search work without extra services.
- One framework and one programming model (routing, loading data, server and client components) across both front ends.
- The two front ends build and deploy independently: a studio deploy doesn't replace or restart the public site, and admin code never ships to `mandrii.com`. A shared host or the shared API can still take both down.

Harder:

- Server components and Next's caching rules are a learning curve: what runs on the server, what is cached and for how long, and that only serializable values pass from server to client components.
- Async server components can't be rendered by Vitest, so pages are tested in a browser (Playwright), which is slower than unit tests and needs a browser in CI.
- Two apps mean two builds and two deploys, and a little configuration per app.
- A page that calls `notFound()` or throws gets the right status code, but its 404 or error text is sent in the React payload and shows only after JavaScript runs; the server HTML body is empty. Crawlers rely on the status, so this is accepted for now.
- Since add-owner-login the API enforces login (ADR-005 records how and why): every `/studio/*` route needs the owner's session (`Authorization: Bearer`), which the studio forwards from its `__Host-session` cookie, and the studio's redirect to `/sign-in` is only a convenience. Deploying the studio still waits for the deploy change's production settings: the API's and studio's public host names, `trustProxy` and per-visitor sign-in limits.
- Some Next.js features (image optimisation, caching across several instances) need setup when self-hosted. One instance with writable, persistent local storage can use the default in-memory and disk cache; the deploy change has to check that this holds.

## Revisit when

- Next.js caching or server components cost more than they give for a site this size: consider React Router.
- The public site turns out to need almost no interactivity: Astro would ship less JavaScript.
- The two apps share enough UI that keeping them apart costs more than it protects.
- The production host needs more than one instance of an app: add a shared cache handler.
