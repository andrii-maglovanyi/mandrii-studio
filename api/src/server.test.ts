import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { type AddressInfo, createServer } from 'node:net';
import { sql } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';
import { hashToken, newToken } from './auth/tokens.js';
import { testDatabase, testDatabaseUrl } from './testing/database.js';
import { waitFor } from './testing/wait-for.js';

/**
 * Starts `src/server.ts` as its own process, the way `npm start` does, with
 * only the variables given (Vitest sets NODE_ENV=test for itself, so nothing
 * is inherited but PATH). DATABASE_URL defaults to the test database, which
 * a valid configuration now needs (api-lifecycle spec).
 */
function startServer(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH ?? '', DATABASE_URL: testDatabaseUrl(), ...env },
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

/**
 * Production needs the six contact variables and the two sign-in ones (api-lifecycle spec). Fake
 * values: nothing in these tests sends a message.
 */
const production = {
  NODE_ENV: 'production',
  TURNSTILE_SECRET_KEY: '0x4AAAAAAAnot-a-real-secret',
  RESEND_API_KEY: 'not-a-real-key',
  CONTACT_EMAIL_FROM: 'contact@example.com',
  CONTACT_EMAIL_TO: 'owner@example.com',
  TELEGRAM_BOT_TOKEN: '1:not-a-real-token',
  TELEGRAM_CHAT_ID: '1',
  OWNER_EMAIL: 'owner@example.com',
  STUDIO_URL: 'https://studio.example',
};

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

  it('exits 1 in production without RESEND_API_KEY, or with a line break in the bot token, never printing it', async () => {
    const server = startServer({
      ...production,
      PORT: '0',
      HOST: '127.0.0.1',
      RESEND_API_KEY: '',
      TELEGRAM_BOT_TOKEN: '1:token-s3cret\nvalue',
    });

    expect(await server.exited).toBe(1);
    expect(server.stderr()).toContain('RESEND_API_KEY is required in production.');
    expect(server.stderr()).toContain('TELEGRAM_BOT_TOKEN must not contain whitespace or control characters.');
    expect(server.stdout() + server.stderr()).not.toContain('s3cret');
    expect(server.stdout()).not.toContain('listening');
  });

  it('starts with a valid configuration and answers /health', async () => {
    const server = startServer({ PORT: '0' });

    const url = await server.listening();
    const res = await fetch(`${url}/health`);

    expect(res.status).toBe(200);
  });

  it('starts without warnings on stderr, such as a deprecated option', async () => {
    const server = startServer({ PORT: '0' });

    await server.listening();

    expect(server.stderr()).toBe('');
  });
});

describe('the database at startup', { timeout: 15_000 }, () => {
  const jsonLines = (stdout: string) =>
    stdout
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as { level: number; msg: string });

  it('exits 1 within 10 s when nothing answers at DATABASE_URL, without listening', async () => {
    const started = Date.now();
    const server = startServer({
      ...production,
      PORT: '0',
      HOST: '127.0.0.1',
      DATABASE_URL: 'postgres://mandrii:pw@127.0.0.1:1/mandrii_test',
    });

    expect(await server.exited).toBe(1);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(jsonLines(server.stdout())).toEqual(expect.arrayContaining([expect.objectContaining({ level: 50, msg: 'database unreachable' })]));
    expect(server.stdout()).not.toContain('listening');
  });

  it('exits 1 on a wrong password, and never prints it', async () => {
    const url = new URL(testDatabaseUrl());
    // eslint-disable-next-line sonarjs/no-hardcoded-passwords -- a deliberately wrong password, to check it's never printed
    url.password = 'wrong-s3cret';
    const server = startServer({ ...production, PORT: '0', HOST: '127.0.0.1', DATABASE_URL: url.href });

    expect(await server.exited).toBe(1);
    expect(jsonLines(server.stdout()).map((line) => line.msg)).toContain('database unreachable');
    expect(server.stdout() + server.stderr()).not.toContain('wrong-s3cret');
  });

  it('exits 0 on SIGTERM during the startup database check, without calling the database unreachable', async () => {
    // A database that accepts the connection and never answers, so the
    // startup check is still waiting when the signal arrives.
    let connected = false;
    const silent = createServer(() => (connected = true));
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address() as AddressInfo;
    try {
      const server = startServer({
        ...production,
        PORT: '0',
        HOST: '127.0.0.1',
        DATABASE_URL: `postgres://mandrii:pw@127.0.0.1:${port}/mandrii_test`,
      });
      await waitFor(() => connected, 'the server to start its database check');

      server.child.kill('SIGTERM');

      expect(await server.exited).toBe(0);
      const messages = jsonLines(server.stdout()).map((line) => line.msg);
      expect(messages).toContain('shutting down');
      expect(messages).not.toContain('database unreachable');
      expect(messages).not.toContain('could not listen');
    } finally {
      silent.close();
    }
  });

  it('stores a post created through the started server in the database', async () => {
    const server = startServer({ PORT: '0' });
    const url = await server.listening();
    const slug = `spawned-${randomUUID()}`;
    // A real session: the route needs one (add-owner-login). Only the token's hash is stored.
    const token = newToken();
    await testDatabase().insertInto('owner_sessions').values({ token_hash: hashToken(token), expires_at: sql<Date>`now() + interval '1 hour'` }).execute();

    const res = await fetch(`${url}/studio/posts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: 'From a process', slug, body: '' }),
    });

    expect(res.status).toBe(201);
    const row = await testDatabase().selectFrom('posts').select('title').where('slug', '=', slug).executeTakeFirst();
    expect(row).toEqual({ title: 'From a process' });
    await testDatabase().deleteFrom('posts').where('slug', '=', slug).execute();
    await testDatabase().deleteFrom('owner_sessions').where('token_hash', '=', hashToken(token)).execute();
  });
});

describe('the contact form in the started server', { timeout: 15_000 }, () => {
  it('answers POST /contact', async () => {
    const server = startServer({ PORT: '0' });
    const url = await server.listening();

    // The honeypot path: answered without calling Cloudflare, Resend or Telegram.
    const res = await fetch(`${url}/contact`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ann', email: 'ann@example.com', message: 'Hi', turnstileToken: 't', referenceCode: 'bot' }),
    });

    expect(res.status).toBe(202);
  });
});

describe('log format', { timeout: 15_000 }, () => {
  async function linesAfterOneRequest(env: Record<string, string>) {
    const server = startServer({ PORT: '0', HOST: '127.0.0.1', ...env });
    const url = await server.listening();
    await fetch(`${url}/health`);
    // Fastify logs "request completed" just after sending the response.
    await waitFor(() => server.stdout().includes('request completed'), 'the request-completed line');
    return server.stdout().split('\n').filter((line) => line !== '');
  }

  const isJsonObject = (line: string) => {
    try {
      const value: unknown = JSON.parse(line);
      return typeof value === 'object' && value !== null;
    } catch {
      return false;
    }
  };

  it('is one JSON object per line in production', async () => {
    const lines = await linesAfterOneRequest(production);

    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const line of lines) {
      expect(JSON.parse(line)).toMatchObject({ level: 30, time: expect.any(Number) as unknown, msg: expect.any(String) as unknown });
    }
  });

  it('is readable text in development', async () => {
    const lines = await linesAfterOneRequest({});

    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines.filter(isJsonObject)).toEqual([]);
    expect(lines.join('\n')).toContain('incoming request');
  });
});

describe('LOG_LEVEL at startup', { timeout: 15_000 }, () => {
  it('exits 1 on an unknown level, naming LOG_LEVEL', async () => {
    const server = startServer({ LOG_LEVEL: 'verbose' });

    expect(await server.exited).toBe(1);
    expect(server.stderr()).toContain('LOG_LEVEL must be one of');
  });
});

describe('stopping', { timeout: 15_000 }, () => {
  it('exits 0 on SIGTERM and logs that it shut down', async () => {
    const server = startServer({ ...production, PORT: '0', HOST: '127.0.0.1' });
    await server.listening();

    server.child.kill('SIGTERM');

    expect(await server.exited).toBe(0);
    const messages = server
      .stdout()
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => (JSON.parse(line) as { msg: string }).msg);
    expect(messages).toEqual(expect.arrayContaining(['shutting down', 'shut down']));
  });

  it('exits 1 and logs the reason when the port is taken', async () => {
    const taken = createServer();
    await new Promise<void>((resolve) => taken.listen(0, '127.0.0.1', resolve));
    const { port } = taken.address() as AddressInfo;
    try {
      const server = startServer({ ...production, PORT: String(port), HOST: '127.0.0.1' });

      expect(await server.exited).toBe(1);
      const errors = server
        .stdout()
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line) as { level: number; msg: string; err?: { message: string } })
        .filter((line) => line.level === 50);
      expect(errors).toMatchObject([{ msg: 'could not listen' }]);
      expect(errors[0]?.err?.message).toContain('address already in use');
    } finally {
      taken.close();
    }
  });
});
