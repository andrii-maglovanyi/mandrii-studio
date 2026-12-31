import { describe, expect, test } from 'vitest';
import type { Suite } from './run.ts';
import { main, suitesFrom } from './workspaces.ts';

// The shape `npm query .workspace` prints: one object per workspace, with its package.json fields.
const listing = JSON.stringify([
  { name: '@mandrii/api', location: 'api', scripts: { test: 'vitest run', dev: 'tsx watch' } },
  { name: '@mandrii/post-markdown', location: 'packages/post-markdown', scripts: { typecheck: 'tsc -p .' } },
  { name: '@mandrii/no-scripts', location: 'packages/no-scripts' },
  { name: '@mandrii/studio', location: 'studio', scripts: { test: 'vitest run && playwright test' } },
]);

describe('suitesFrom', () => {
  test('gives one npm test run per workspace with a test script, and none for the others', () => {
    expect(suitesFrom(listing)).toEqual([
      { name: '@mandrii/api', command: 'npm', args: ['run', 'test', '--workspace', '@mandrii/api'] },
      { name: '@mandrii/studio', command: 'npm', args: ['run', 'test', '--workspace', '@mandrii/studio'] },
    ]);
  });

  test.each([
    ['not JSON', 'npm ERR! something'],
    ['not a list', '{"name":"@mandrii/api"}'],
    ['an empty list', '[]'],
    ['a workspace without a name', '[{"scripts":{"test":"vitest run"}}]'],
    // Code review: npm leaving out `scripts` would otherwise run nothing and pass.
    ['workspaces none of which has a test script', '[{"name":"@mandrii/api","location":"api"}]'],
  ])('refuses output that is %s', (_what, output) => {
    expect(() => suitesFrom(output)).toThrow(/workspaces/);
  });
});

describe('main', () => {
  /** Runs main with a listing and records what it wrote and which suites it ran. */
  async function runMain(query: () => Promise<string>) {
    let output = '';
    const ran: Suite[][] = [];
    const code = await main({
      query,
      run: (suites) => {
        ran.push(suites);
        return Promise.resolve(0);
      },
      write: (text) => (output += text),
    });
    return { code, output, ran };
  }

  test('runs the suites of the listed workspaces', async () => {
    const { code, ran } = await runMain(() => Promise.resolve(listing));

    expect(code).toBe(0);
    expect(ran.map((suites) => suites.map((suite) => suite.name))).toEqual([['@mandrii/api', '@mandrii/studio']]);
  });

  test('when the listing fails, it prints the error, starts no suite and fails', async () => {
    const { code, output, ran } = await runMain(() => Promise.reject(new Error('npm query exited with 1')));

    expect(code).not.toBe(0);
    expect(output).toContain('npm query exited with 1');
    expect(ran).toEqual([]);
  });

  test('when the listing can’t be read, it prints why, starts no suite and fails', async () => {
    const { code, output, ran } = await runMain(() => Promise.resolve('not json'));

    expect(code).not.toBe(0);
    expect(output).toMatch(/workspaces/);
    expect(ran).toEqual([]);
  });
});
