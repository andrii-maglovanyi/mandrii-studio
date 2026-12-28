import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@hey-api/openapi-ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiClientConfig } from '../openapi-ts.config.ts';

const committedDir = fileURLToPath(new URL('./gen', import.meta.url));

/** Every file under `dir` as path → content; a missing directory is an empty set. */
async function readTree(dir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  let entries;
  try {
    entries = await readdir(dir, { recursive: true, withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return files;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(relative(dir, path), await readFile(path, 'utf8'));
  }
  return files;
}

let freshDir: string;
let fresh: Map<string, string>;

beforeAll(async () => {
  freshDir = await mkdtemp(join(tmpdir(), 'api-client-'));
  await createClient({
    ...apiClientConfig,
    output: { ...apiClientConfig.output, path: freshDir },
    logs: { file: false, level: 'silent' },
  });
  fresh = await readTree(freshDir);
});

afterAll(async () => {
  await rm(freshDir, { recursive: true, force: true });
});

describe('the generated API client', () => {
  it('equals a fresh generation from api/openapi.yaml', async () => {
    const committed = await readTree(committedDir);
    const message = 'packages/api-client/src/gen is out of date: run `npm run api-client -w @mandrii/api-client` and commit it';

    const byPath = (a: string, b: string) => a.localeCompare(b);
    expect([...committed.keys()].toSorted(byPath), message).toEqual([...fresh.keys()].toSorted(byPath));
    for (const [path, content] of fresh) {
      expect(committed.get(path), `${message} (${path})`).toBe(content);
    }
  });

  it('imports its own modules without a .js extension, as Next’s bundler resolves them', () => {
    // NodeNext-style `./client.gen.js` imports pass tsc but fail `next build`.
    const jsImports = [...fresh].flatMap(([path, content]) =>
      [...content.matchAll(/from '(\.{1,2}\/[^']*\.js)'/g)].map((match) => `${path}: ${match[1]}`),
    );

    expect(jsImports).toEqual([]);
  });
});
