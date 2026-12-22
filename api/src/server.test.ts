import { type ChildProcess, spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * Starts `src/server.ts` as its own process, the way `npm start` does, with
 * only the variables given (Vitest sets NODE_ENV=test for itself, so nothing
 * is inherited but PATH).
 */
function startServer(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH ?? '', ...env },
  });
  running.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
  const exited = new Promise<number | null>((resolve) => {
    child.once('exit', (code) => {
      running.delete(child);
      resolve(code);
    });
  });

  /** Resolves with the server's base URL once it logs that it's listening. */
  const listening = () =>
    new Promise<string>((resolve, reject) => {
      const check = () => {
        const match = /listening at (http:\/\/[\w.:]+)/.exec(stdout);
        if (match?.[1]) {
          child.stdout.off('data', check);
          resolve(match[1]);
        }
      };
      child.stdout.on('data', check);
      void exited.then((code) => reject(new Error(`exited with ${code}: ${stderr}`)));
      check();
    });

  return { child, exited, listening, stdout: () => stdout, stderr: () => stderr };
}

const running = new Set<ChildProcess>();
afterEach(() => {
  for (const child of running) child.kill('SIGKILL');
});

describe('startup', { timeout: 15_000 }, () => {
  it('exits 1 on an invalid PORT, naming it on stderr without a stack trace', async () => {
    const server = startServer({ PORT: 'abc' });

    expect(await server.exited).toBe(1);
    expect(server.stderr()).toContain('PORT must be an integer from 0 to 65535, got "abc".');
    // A stack frame line looks like "    at main (file.ts:1:2)".
    expect(server.stderr()).not.toContain('\n    at ');
    expect(server.stdout()).not.toContain('listening');
  });

  it('names every bad variable on stderr', async () => {
    const server = startServer({ PORT: 'abc', NODE_ENV: 'prod' });

    expect(await server.exited).toBe(1);
    expect(server.stderr()).toContain('PORT must be');
    expect(server.stderr()).toContain('NODE_ENV must be');
  });

  it('starts with a valid configuration and answers /health', async () => {
    const server = startServer({ PORT: '0' });

    const url = await server.listening();
    const res = await fetch(`${url}/health`);

    expect(res.status).toBe(200);
  });
});
