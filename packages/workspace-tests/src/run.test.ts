import { describe, expect, test } from 'vitest';
import { runSuites, type Suite } from './run.ts';

/** A suite whose command is a small Node script. */
function node(name: string, script: string): Suite {
  return { name, command: process.execPath, args: ['-e', script] };
}

/** Runs the suites and returns the exit code and everything written. */
async function run(suites: Suite[]) {
  let output = '';
  const code = await runSuites(suites, { write: (text) => (output += text) });
  return { code, output };
}

/** The suite's output lines, between its `── name` header and its `passed:`/`failed:` line. */
function block(output: string, name: string): string[] {
  const lines = output.split('\n');
  const start = lines.indexOf(`── ${name}`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith(`passed: ${name} `) || line.startsWith(`failed: ${name} `));
  return end === -1 ? rest : rest.slice(0, end);
}

describe('runSuites', () => {
  test('prints each suite’s output as one block under its name, though both print at the same time', async () => {
    const { code, output } = await run([
      node('slow', `console.log('slow 1'); setTimeout(() => console.log('slow 2'), 300);`),
      node('fast', `console.log('fast 1'); setTimeout(() => console.log('fast 2'), 100);`),
    ]);

    expect(code).toBe(0);
    expect(block(output, 'slow').filter(Boolean)).toEqual(['slow 1', 'slow 2']);
    expect(block(output, 'fast').filter(Boolean)).toEqual(['fast 1', 'fast 2']);
  });

  test('runs the suites at the same time', async () => {
    // Each prints when it started and ended; run one after the other, b would start after a ended.
    const timed = `console.log('start', Date.now()); setTimeout(() => console.log('end', Date.now()), 400);`;
    const { output } = await run([node('a', timed), node('b', timed)]);

    const time = (name: string, mark: string) => Number(block(output, name).find((line) => line.startsWith(mark))?.split(' ')[1]);
    expect(time('b', 'start')).toBeLessThan(time('a', 'end'));
    expect(time('a', 'start')).toBeLessThan(time('b', 'end'));
  });

  test('a failing suite doesn’t stop the others, is named in the summary, and fails the run', async () => {
    const { code, output } = await run([
      node('broken', `console.error('boom'); process.exit(3);`),
      node('fine', `setTimeout(() => console.log('fine done'), 300);`),
    ]);

    expect(code).not.toBe(0);
    expect(block(output, 'broken')).toContain('boom');
    expect(block(output, 'fine')).toContain('fine done');
    const summary = output.slice(output.indexOf('Summary'));
    expect(summary).toMatch(/failed\s+broken/);
    expect(summary).toMatch(/passed\s+fine/);
  });

  test('a command that can’t start counts as failed and shows its error', async () => {
    const { code, output } = await run([
      { name: 'missing', command: '/nonexistent/command', args: [] },
      node('fine', `console.log('fine done');`),
    ]);

    expect(code).not.toBe(0);
    expect(block(output, 'missing').join('\n')).toContain('ENOENT');
    expect(output.slice(output.indexOf('Summary'))).toMatch(/failed\s+missing/);
  });
});
