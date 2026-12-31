import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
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
    // Each says it has started, then waits for the other to say so: run one after the other,
    // the first would give up waiting and fail.
    const folder = await mkdtemp(join(tmpdir(), 'workspace-tests-'));
    const barrier = (own: string, other: string) =>
      `const fs = require('node:fs'), path = require('node:path'), dir = ${JSON.stringify(folder)};
       fs.writeFileSync(path.join(dir, ${JSON.stringify(own)}), '');
       const started = Date.now();
       const wait = setInterval(() => {
         if (fs.existsSync(path.join(dir, ${JSON.stringify(other)}))) { clearInterval(wait); console.log('met'); }
         else if (Date.now() - started > 5000) process.exit(1);
       }, 20);`;
    try {
      const { code, output } = await run([node('a', barrier('a', 'b')), node('b', barrier('b', 'a'))]);

      expect(code).toBe(0);
      expect(block(output, 'a')).toContain('met');
      expect(block(output, 'b')).toContain('met');
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  test('keeps a character whose bytes arrive in two pieces', async () => {
    // ✘ is three bytes; the first two and the last one are written apart.
    const { output } = await run([
      node('split', `process.stdout.write(Buffer.from([0xe2, 0x9c])); setTimeout(() => process.stdout.write(Buffer.from([0x98, 0x0a])), 100);`),
    ]);

    expect(block(output, 'split')).toContain('✘');
  });

  // Code review: a stop of one suite must send nothing to its process group once it has gone,
  // though another suite keeps the run going: the system may give that group number to a new
  // process group by then.
  test('sends nothing to a suite’s group after it has gone, while another suite keeps the run going', { timeout: 15_000 }, async () => {
    const folder = await mkdtemp(join(tmpdir(), 'workspace-tests-'));
    const ready = (name: string) => `require('node:fs').writeFileSync(${JSON.stringify(join(folder, name))}, String(process.pid));`;
    const kill = vi.spyOn(process, 'kill');
    const started: number[] = [];
    try {
      const controller = new AbortController();
      const running = runSuites(
        [
          // Stops at once on SIGINT.
          node('quick', `${ready('quick')} setInterval(() => {}, 1000);`),
          // Ignores SIGINT and keeps the run going until it is killed after the grace period.
          node('stubborn', `${ready('stubborn')} process.on('SIGINT', () => {}); setInterval(() => {}, 1000);`),
        ],
        { write: () => undefined, signal: controller.signal },
      );
      const pidOf = async (name: string) => {
        let text = '';
        await expect.poll(async () => (text = await readFile(join(folder, name), 'utf8').catch(() => ''))).not.toBe('');
        return Number(text);
      };
      const quick = await pidOf('quick');
      started.push(quick, await pidOf('stubborn'));

      controller.abort();
      await running;

      const sentToQuick = kill.mock.calls.filter(([pid, signal]) => pid === -quick && signal !== 0).map(([, signal]) => signal);
      expect(sentToQuick).toEqual(['SIGINT']);
    } finally {
      kill.mockRestore();
      // A red run can leave the suites running.
      for (const pid of started) if (alive(pid)) process.kill(pid, 'SIGKILL');
      await rm(folder, { recursive: true, force: true });
    }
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

/** True while a process with this pid exists. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Resolves true if something accepts a connection on the port, false if it's refused. */
function listening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

describe('runInterruptible', () => {
  const leftovers: number[] = [];
  const runners: ChildProcess[] = [];
  let folder = '';

  /** Starts a runner process with these suites and keeps it for the cleanup. */
  function startRunnerProcess(suites: Suite[]) {
    const runnerScript = `import { runInterruptible } from ${JSON.stringify(new URL('./run.ts', import.meta.url).href)};
      process.exitCode = await runInterruptible(JSON.parse(process.argv[1]), (text) => process.stdout.write(text));`;
    const runner = spawn(process.execPath, ['--input-type=module', '-e', runnerScript, JSON.stringify(suites)], { stdio: 'ignore' });
    runners.push(runner);
    return { runner, exited: once(runner, 'exit') };
  }

  afterEach(async () => {
    // A red run can leave its runner and the suite's processes behind; don't let them outlive
    // the test. A runner still going gets SIGTERM, so it stops its own suites, then SIGKILL.
    for (const runner of runners.splice(0)) {
      if (runner.exitCode !== null || runner.signalCode !== null) continue;
      const exited = once(runner, 'exit');
      runner.kill('SIGTERM');
      const timer = setTimeout(() => runner.kill('SIGKILL'), 8_000);
      await exited;
      clearTimeout(timer);
    }
    for (const pid of leftovers.splice(0)) if (alive(pid)) process.kill(pid, 'SIGKILL');
    if (folder !== '') await rm(folder, { recursive: true, force: true });
  });

  /** Starts a runner whose one suite starts a server; resolves once that server listens. */
  async function startRunner(serverSetup = '', serverStdio: 'inherit' | 'ignore' = 'inherit') {
    folder = await mkdtemp(join(tmpdir(), 'workspace-tests-'));
    const ready = join(folder, 'ready');
    // The suite's command starts a server of its own, as Playwright starts web servers.
    const server = `${serverSetup} require('node:net').createServer().listen(0, '127.0.0.1', function () {
      require('node:fs').writeFileSync(${JSON.stringify(ready)}, this.address().port + ' ' + process.pid + ' ' + process.ppid);
    });`;
    const suite = node('servers', `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(server)}], { stdio: '${serverStdio}' });`);
    const { runner, exited } = startRunnerProcess([suite]);

    let content = '';
    await expect.poll(async () => (content = await readFile(ready, 'utf8').catch(() => '')), { timeout: 10_000 }).not.toBe('');
    const [port, serverPid, suitePid] = content.split(' ').map(Number) as [number, number, number];
    leftovers.push(serverPid, suitePid);
    expect(await listening(port)).toBe(true);
    return { runner, exited, port, serverPid, suitePid };
  }

  test('SIGTERM stops each suite and the processes it started, closes their ports, and fails the run', async () => {
    const { runner, exited, port, serverPid, suitePid } = await startRunner();

    runner.kill('SIGTERM');
    const [code] = (await exited) as [number | null, NodeJS.Signals | null];

    expect(code).toBe(143);
    await expect.poll(() => listening(port)).toBe(false);
    await expect.poll(() => alive(serverPid)).toBe(false);
    await expect.poll(() => alive(suitePid)).toBe(false);
  });

  test('a suite that starts servers in their own group, as Playwright does, is asked to stop them', async () => {
    folder = await mkdtemp(join(tmpdir(), 'workspace-tests-'));
    const ready = join(folder, 'ready');
    const server = `require('node:net').createServer().listen(0, '127.0.0.1', function () {
      require('node:fs').writeFileSync(${JSON.stringify(ready)}, this.address().port + ' ' + process.pid);
    });`;
    // Like Playwright: its web servers lead their own process groups, and only SIGINT makes
    // it stop them before it exits. SIGTERM ends it at once and leaves them running.
    const playwrightLike = node(
      'playwright-like',
      `const s = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(server)}], { detached: true, stdio: 'ignore' });
       process.on('SIGINT', () => { process.kill(-s.pid, 'SIGTERM'); process.exit(130); });
       setInterval(() => {}, 1000);`,
    );
    const { runner, exited } = startRunnerProcess([playwrightLike]);
    let content = '';
    await expect.poll(async () => (content = await readFile(ready, 'utf8').catch(() => '')), { timeout: 10_000 }).not.toBe('');
    const [port, serverPid] = content.split(' ').map(Number) as [number, number];
    leftovers.push(serverPid);
    expect(await listening(port)).toBe(true);

    runner.kill('SIGTERM');
    await exited;

    await expect.poll(() => listening(port)).toBe(false);
    expect(alive(serverPid)).toBe(false);
  });

  test('SIGINT (Ctrl+C) stops them the same way', async () => {
    const { runner, exited, port, serverPid } = await startRunner();

    runner.kill('SIGINT');
    const [code] = (await exited) as [number | null, NodeJS.Signals | null];

    expect(code).toBe(130);
    await expect.poll(() => listening(port)).toBe(false);
    await expect.poll(() => alive(serverPid)).toBe(false);
  });

  test('a process that ignores the signal to stop is killed after the grace period', { timeout: 15_000 }, async () => {
    const { runner, exited, port, serverPid } = await startRunner(`process.on('SIGINT', () => {}); process.on('SIGTERM', () => {});`);

    runner.kill('SIGTERM');
    await exited;

    await expect.poll(() => listening(port), { timeout: 8_000 }).toBe(false);
    expect(alive(serverPid)).toBe(false);
  });

  // Code review: the suite's own process exits at once, and a process it started that ignores
  // the signal and doesn't share its output is all that's left. It must still be killed.
  test('a process left behind by a suite that has already exited is killed after the grace period', { timeout: 15_000 }, async () => {
    const { runner, exited, port, serverPid } = await startRunner(`process.on('SIGINT', () => {}); process.on('SIGTERM', () => {});`, 'ignore');

    runner.kill('SIGTERM');
    await exited;

    await expect.poll(() => listening(port), { timeout: 8_000 }).toBe(false);
    expect(alive(serverPid)).toBe(false);
  });
});
