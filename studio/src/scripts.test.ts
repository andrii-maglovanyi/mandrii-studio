import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

// The page tests start the studio through `npm run start` and check the real binding;
// nothing starts `npm run dev` in a test, so both scripts are read here as well.
const { scripts } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
  scripts: Record<string, string>;
};

describe('the studio’s server scripts', () => {
  it.each(['dev', 'start'])('%s listens on 127.0.0.1, on PORT or 3002', (name) => {
    expect(scripts[name]).toContain('-H 127.0.0.1');
    expect(scripts[name]).toContain('-p ${PORT:-3002}');
  });
});
