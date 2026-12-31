// Which suites `npm test` runs: one per workspace with a `test` script, as npm's own
// `--workspaces --if-present` chose before (speed-up-test-runs design.md §1).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Suite } from './run.ts';

interface Workspace {
  name: string;
  scripts?: Record<string, unknown>;
}

function isWorkspace(value: unknown): value is Workspace {
  return typeof value === 'object' && value !== null && typeof (value as { name?: unknown }).name === 'string';
}

/** The suites from `npm query .workspace` output; throws when the output isn't a list of workspaces. */
export function suitesFrom(output: string): Suite[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new Error(`Couldn't read the workspaces: npm query printed something that isn't JSON.`);
  }
  // Never pass on a partial set: an empty or malformed list fails the run.
  if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every(isWorkspace)) {
    throw new Error(`Couldn't read the workspaces: npm query didn't print a list of workspaces.`);
  }
  const suites = parsed
    .filter((workspace) => typeof workspace.scripts?.test === 'string')
    .map(({ name }) => ({ name, command: 'npm', args: ['run', 'test', '--workspace', name] }));
  // No suite at all would pass without running a test.
  if (suites.length === 0) throw new Error(`Couldn't read the workspaces: npm query listed no workspace with a test script.`);
  return suites;
}

/** Lists the repo's workspaces with npm, from the current directory. */
export async function queryWorkspaces(): Promise<string> {
  const { stdout } = await promisify(execFile)('npm', ['query', '.workspace'], { maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

export interface MainOptions {
  query: () => Promise<string>;
  run: (suites: Suite[]) => Promise<number>;
  write: (text: string) => void;
}

/** Lists the workspaces, then runs their suites; a listing that fails starts nothing. */
export async function main({ query, run, write }: MainOptions): Promise<number> {
  let suites: Suite[];
  try {
    suites = suitesFrom(await query());
  } catch (error) {
    write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  return run(suites);
}
