# studio

The owner's studio at `studio.mandrii.com`: a Next.js 16 app (App Router, React 19) for managing the blog's posts. It reads and changes posts only through the API, with the typed client in [`@mandrii/api-client`](../packages/api-client/README.md). Why Next.js, and why a separate app from the public site: `docs/decisions/ADR-004-nextjs-for-web-and-studio.md`.

The API's studio routes have no login yet, so the studio runs only on this machine and is not deployed until owner login exists.

Use Node 26 (`.nvmrc`). Run commands from the repo root.

## Run it against the local API

Start the API (see [api/README.md](../api/README.md)), then:

```sh
API_URL=http://127.0.0.1:3000 npm run dev -w studio
```

Then open http://127.0.0.1:3002. The `dev` and `start` scripts listen on `127.0.0.1` only (Next listens on every address by default), on port 3002 unless `PORT` says otherwise. Use `127.0.0.1`, not `localhost`, which can resolve to `::1`, where nothing listens.

| Command | What it does |
|---|---|
| `npm run dev -w studio` | Development server on http://127.0.0.1:3002 |
| `npm run build -w studio` | Production build |
| `npm run start -w studio` | Serves the production build (needs `API_URL`) |
| `npm run typecheck -w studio` | `next typegen` (route types and `next-env.d.ts`), then `tsc -p .` |
| `npm test -w studio` | Vitest, then `next build`, then the Playwright page tests |
