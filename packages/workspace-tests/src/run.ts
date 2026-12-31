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
}

interface Result {
  name: string;
  passed: boolean;
  seconds: number;
}

/** Runs one suite to its end, with stdout and stderr in one buffer. */
function runOne(suite: Suite): Promise<{ passed: boolean; output: string }> {
  return new Promise((resolve) => {
    let output = '';
    const child = spawn(suite.command, suite.args, { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    // A command that can't start emits 'error' and, for a spawn failure, no 'close' after it.
    child.on('error', (error) => resolve({ passed: false, output: `${output}${error.message}\n` }));
    child.on('close', (code, signal) => {
      const ending = signal === null ? '' : `Stopped by ${signal}.\n`;
      resolve({ passed: code === 0, output: output + ending });
    });
  });
}

/** Runs every suite at once; resolves to the exit code: 0 when all passed, 1 otherwise. */
export async function runSuites(suites: Suite[], { write }: RunOptions): Promise<number> {
  write(`Running ${suites.map((suite) => suite.name).join(', ')}\n`);
  const results = await Promise.all(
    suites.map(async (suite): Promise<Result> => {
      const started = performance.now();
      const { passed, output } = await runOne(suite);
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
