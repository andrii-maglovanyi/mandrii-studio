# web

The public site at `mandrii.com`: a Next.js 16 app (App Router, React 19). It reads posts only from the API, through the contract in `api/openapi.yaml`. Why Next.js, and why a separate app from the studio: `docs/decisions/ADR-004-nextjs-for-web-and-studio.md`.

Use Node 26 (`.nvmrc`). Run commands from the repo root.

## Commands

| Command | What it does |
|---|---|
| `npm run dev -w web` | Development server on http://localhost:3000 |
| `npm run build -w web` | Production build |
| `npm run start -w web` | Serves the production build |
| `npm run typecheck -w web` | `next typegen` (route types and `next-env.d.ts`), then `tsc -p .` |

`typecheck` runs `next typegen` first because the route types and `next-env.d.ts` are generated and not committed, so a clean checkout has none until it runs.
