// Runs several test suites at the same time. Each suite's output is kept apart and printed
// as one block when that suite ends, so outputs never interleave; a summary follows.
// speed-up-test-runs design.md §1.
import { spawn } from 'node:child_process';

export interface Suite {
  name: string;
  command: string;
  args: string[];
}

export interface RunOptions {
  write: (text: string) => void;
  /** When aborted, every suite and every process it started is stopped. */
  signal?: AbortSignal;
}

/** How long a suite's processes get to stop after SIGINT before they're killed. */
const graceMs = 5_000;

/** Signals a whole process group; a group that has already gone is fine. */
function signalGroup(pid: number, signal: NodeJS.Signals) {
  try {
    process.kill(-pid, signal);
  } catch {
    // ESRCH: nothing left in the group.
  }
}

/** True while any process of the group is left. */
function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * After a stop, waits until the whole group has gone, killing what is left when the grace
 * period ends. The suite's own process can exit first and leave processes behind that ignore
 * the signal and don't share its output, so its exit alone doesn't mean the group has gone.
 */
async function groupGone(pid: number, stoppedAt: number) {
  while (groupAlive(pid)) {
    if (performance.now() - stoppedAt >= graceMs) {
      signalGroup(pid, 'SIGKILL');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

interface Result {
  name: string;
  passed: boolean;
  seconds: number;
}

/**
 * Runs one suite to its end, with stdout and stderr in one buffer. The suite leads its own
 * process group (`detached`), so stopping it reaches every process it started, such as
 * Playwright's web servers. Ctrl+C in a terminal reaches only the runner's group, so the
 * runner passes it on (runInterruptible).
 */
function runOne(suite: Suite, signal: AbortSignal | undefined): Promise<{ passed: boolean; output: string }> {
  return new Promise((resolve) => {
    let output = '';
    const child = spawn(suite.command, suite.args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let stoppedAt: number | undefined;
    const stop = () => {
      if (child.pid === undefined) return;
      const pid = child.pid;
      stoppedAt = performance.now();
      // SIGINT, as Ctrl+C in a terminal sends it: Playwright stops its web servers, which
      // lead groups of their own, only on SIGINT; on SIGTERM it exits and leaves them running.
      signalGroup(pid, 'SIGINT');
      setTimeout(() => signalGroup(pid, 'SIGKILL'), graceMs).unref();
    };
    if (signal?.aborted === true) stop();
    signal?.addEventListener('abort', stop, { once: true });
    child.on('close', () => signal?.removeEventListener('abort', stop));
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    // A command that can't start emits 'error' and, for a spawn failure, no 'close' after it.
    child.on('error', (error) => resolve({ passed: false, output: `${output}${error.message}\n` }));
    child.on('close', (code, signal) => {
      const ending = signal === null ? '' : `Stopped by ${signal}.\n`;
      const result = { passed: code === 0, output: output + ending };
      if (stoppedAt === undefined || child.pid === undefined) resolve(result);
      else void groupGone(child.pid, stoppedAt).then(() => resolve(result));
    });
  });
}

/** Runs every suite at once; resolves to the exit code: 0 when all passed, 1 otherwise. */
export async function runSuites(suites: Suite[], { write, signal }: RunOptions): Promise<number> {
  write(`Running ${suites.map((suite) => suite.name).join(', ')}\n`);
  const results = await Promise.all(
    suites.map(async (suite): Promise<Result> => {
      const started = performance.now();
      const { passed, output } = await runOne(suite, signal);
      const seconds = Math.round((performance.now() - started) / 1000);
      const ending = output === '' || output.endsWith('\n') ? '' : '\n';
      write(`\n── ${suite.name}\n${output}${ending}${passed ? 'passed' : 'failed'}: ${suite.name} (${String(seconds)} s)\n`);
      return { name: suite.name, passed, seconds };
    }),
  );

  const width = Math.max(...results.map((result) => result.name.length));
  write('\nSummary\n');
  for (const { name, passed, seconds } of results) {
    write(`  ${passed ? 'passed' : 'failed'}  ${name.padEnd(width)}  ${String(seconds)} s\n`);
  }
  return results.every((result) => result.passed) ? 0 : 1;
}

const exitCodes = { SIGINT: 130, SIGTERM: 143 } as const;

/**
 * Runs the suites and stops them all on Ctrl+C (SIGINT) or SIGTERM, then exits the way a
 * process stopped by that signal does (130 or 143).
 */
export async function runInterruptible(suites: Suite[], write: (text: string) => void): Promise<number> {
  const controller = new AbortController();
  let stoppedBy: keyof typeof exitCodes | undefined;
  const handlers = (Object.keys(exitCodes) as (keyof typeof exitCodes)[]).map((name) => {
    const handler = () => {
      if (stoppedBy !== undefined) return;
      stoppedBy = name;
      write(`\nStopping every suite (${name})…\n`);
      controller.abort();
    };
    process.on(name, handler);
    return [name, handler] as const;
  });
  try {
    const code = await runSuites(suites, { write, signal: controller.signal });
    return stoppedBy === undefined ? code : exitCodes[stoppedBy];
  } finally {
    for (const [name, handler] of handlers) process.off(name, handler);
  }
}
