import { fileURLToPath } from 'node:url';
import type { UserConfig } from '@hey-api/openapi-ts';

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Generates the typed API client in src/gen/ from the API's contract.
 * Run `npm run api-client -w @mandrii/api-client` after api/openapi.yaml changes, and commit the output.
 * The drift test (src/gen.test.ts) uses this same config.
 */
export const apiClientConfig = {
  input: fromHere('../../api/openapi.yaml'),
  output: {
    path: fromHere('./src/gen'),
    // Extensionless relative imports, which Next's bundler resolves. Without this the
    // generator copies the import style of a tsconfig it finds by walking up from its own
    // install directory, which can be the repo's NodeNext base (`./client.gen.js`): that
    // passes tsc but fails `next build`. Naming our tsconfig as well removes the guess.
    module: { extension: null },
    tsConfigPath: fromHere('./tsconfig.json'),
  },
  // The Next.js client passes Next's `next: { revalidate, tags }` options through to fetch.
  plugins: ['@hey-api/client-next', '@hey-api/typescript', '@hey-api/sdk'],
} satisfies UserConfig;

export default apiClientConfig;
