# @mandrii/api-client

The typed API client for `web/` and `studio/`, generated from the API's contract (`api/openapi.yaml`) by `@hey-api/openapi-ts` with its Next.js client. Why this generator: `openspec/changes/archive/2026-12-28-add-web-app/design.md` §2.

`src/gen/` is generated and committed. Never edit it: after the contract changes, regenerate it and commit the result.

```sh
npm run api-client -w @mandrii/api-client
```

`npm test` fails while `src/gen/` is out of date: `src/gen.test.ts` generates into a temporary directory with the same config (`openapi-ts.config.ts`) and compares every file.

The package has no build step. Its `exports` point at the TypeScript files, which Next.js and Vitest compile themselves:

```ts
import { listStudioPosts, type StudioPostPage } from '@mandrii/api-client';
import { createClient, createConfig } from '@mandrii/api-client/client';
```

| Command | What it does |
|---|---|
| `npm run api-client -w @mandrii/api-client` | Regenerates `src/gen/` |
| `npm test -w @mandrii/api-client` | The drift and import-style checks |
| `npm run typecheck -w @mandrii/api-client` | `tsc -p .` |
