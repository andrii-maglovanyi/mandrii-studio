import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { createServer, type Server } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Browser } from '@playwright/test';
import { fakeApi } from '../playwright.config.ts';
import { probeLoopback } from '../scripts/serve-wifi.ts';
import { sessionCookieHeader } from './session.ts';

// The Wi-Fi server, live (add-owner-login design.md §12, specs/studio-site "The studio listens
// only on this machine"). Its own production build, a throwaway certificate for localhost and
// 127.0.0.1, and `node scripts/serve-wifi.ts` spawned directly (an `npm run` child could
// outlive the test), on ports 3208 and 3209. STUDIO_HOST=localhost, so the certificate's
// names are enough and no navigation is redirected.
test.describe.configure({ mode: 'serial' });

const studioDir = join(import.meta.dirname, '..');
// Under test-results/, which Git and ESLint already ignore; never .next-wifi, the owner's own build.
const distDir = 'test-results/wifi-build';
const port = 3208;
const otherPort = 3209;
const origin = `https://localhost:${String(port)}`;

let work = '';
let server: Started | undefined;

type Started = { child: ChildProcess; output: () => string; exited: Promise<number | null> };

/** Spawns the Wi-Fi server on this port with the test's certificate and build. */
function start(onPort: number): Started {
  const child = spawn(process.execPath, ['scripts/serve-wifi.ts'], {
    cwd: studioDir,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
      STUDIO_DIST_DIR: distDir,
      STUDIO_CERTS_DIR: work,
      NODE_EXTRA_CA_CERTS: join(work, 'studio.pem'),
      STUDIO_HOST: 'localhost',
      PORT: String(onPort),
      API_URL: fakeApi,
    },
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const exited = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
  return { child, output: () => output, exited };
}

/** The exit code, or 'still running' after 20 s (the server started after all). */
async function exitCode(started: Started): Promise<number | null | 'still running'> {
  let timer: NodeJS.Timeout | undefined;
  const result = await Promise.race([
    started.exited,
    new Promise<'still running'>((resolve) => (timer = setTimeout(() => resolve('still running'), 20_000))),
  ]);
  clearTimeout(timer);
  if (result === 'still running') {
    started.child.kill('SIGTERM');
    await started.exited;
  }
  return result;
}

type Answer = { status: number; body: string } | { error: string };

/**
 * A raw HTTPS request to host:port with this Host header. It trusts only the test's certificate
 * and checks it names localhost, whatever the Host header says.
 */
function rawHttps(host: string, path: string, headers: Record<string, string>): Promise<Answer> {
  const ca = readFileSync(join(work, 'studio.pem'));
  return new Promise((resolve) => {
    const request = httpsRequest({ host, port, path, headers, ca, servername: 'localhost', timeout: 10_000 }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString()));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
    });
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', (error) => resolve({ error: error.message }));
    request.end();
  });
}

async function signedOutBrowser(browser: Browser) {
  return browser.newContext({ ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(240_000);
  await request.post(`${fakeApi}/actions/__reset`);
  work = await mkdtemp(join(tmpdir(), 'studio-wifi-live-'));
  // openssl from PATH: it lives in different places on macOS (Homebrew) and on CI.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    // A named curve: LibreSSL (macOS's /usr/bin/openssl) writes explicit parameters otherwise, which Chromium refuses.
    '-pkeyopt', 'ec_param_enc:named_curve', '-nodes',
    '-keyout', join(work, 'studio-key.pem'), '-out', join(work, 'studio.pem'), '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
  ], { stdio: 'ignore' });
  // Its own build folder (design.md §12): the test doesn't depend on, or change, .next or .next-wifi.
  await promisify(execFile)(process.execPath, [createRequire(import.meta.url).resolve('next/dist/bin/next'), 'build'], {
    cwd: studioDir,
    env: { ...process.env, NODE_ENV: 'production', STUDIO_DIST_DIR: distDir, NEXT_TELEMETRY_DISABLED: '1' },
  });
  server = start(port);
  await expect.poll(() => server?.output() ?? '', { timeout: 60_000 }).toMatch(/The studio is on|didn’t start/);
  expect(server.output()).toContain(`The studio is on https://localhost:${String(port)}`);
});

test.afterAll(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
  if (server !== undefined) {
    server.child.kill('SIGTERM');
    expect(await server.exited).toBe(0);
  }
  expect(await probeLoopback(port)).toEqual([]);
  expect(await probeLoopback(otherPort)).toEqual([]);
  await rm(work, { recursive: true, force: true });
});

test('answers the sign-in page over HTTPS on 127.0.0.1', async () => {
  const answer = await rawHttps('127.0.0.1', '/sign-in', { host: `127.0.0.1:${String(port)}` });
  expect(answer).toMatchObject({ status: 200 });
  expect('body' in answer && answer.body).toContain('Sign in');
});

test('gives no page over plain HTTP on its port', async () => {
  const answer = await new Promise<string>((resolve) => {
    const request = httpGet({ host: '127.0.0.1', port, path: '/sign-in', timeout: 5_000 }, (response) => resolve(`status ${String(response.statusCode)}`));
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', () => resolve('no answer'));
  });
  expect(answer).toBe('no answer');
});

test('answers on IPv6: [::1] with Host localhost gets the sign-in page', async () => {
  const answer = await rawHttps('::1', '/sign-in', { host: `localhost:${String(port)}` });
  expect(answer).toMatchObject({ status: 200 });
  expect('body' in answer && answer.body).toContain('Sign in');
});

test('has no development endpoints, even with a session cookie', async () => {
  const answer = await rawHttps('127.0.0.1', '/__nextjs_launch-editor?file=package.json', { host: `localhost:${String(port)}`, cookie: sessionCookieHeader });
  expect(answer).toMatchObject({ status: 404 });
});

test('answers 421 to another Host', async () => {
  expect(await rawHttps('127.0.0.1', '/sign-in', { host: 'evil.example' })).toMatchObject({ status: 421 });
});

test('signs in through the link page and out again, with no failed redirect fetch', async ({ browser }) => {
  const context = await signedOutBrowser(browser);
  const page = await context.newPage();
  const token = `w${randomUUID().replaceAll('-', '')}wwwwwwwwww`;

  await page.goto(`${origin}/sign-in/link#${token}`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');

  await page.getByRole('button', { name: /^Account/ }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(`${origin}/sign-in?signed-out=1`);
  await context.close();

  expect(server?.output()).not.toContain('failed to get redirect response');
});

test.describe('another server already on the port', () => {
  const blockers: Server[] = [];
  const spawned: Started[] = [];
  test.afterEach(async () => {
    // A failed or timed-out test may leave its server running: stop it, so no port stays taken.
    await Promise.all(
      spawned.splice(0).map(async (started) => {
        if (started.child.exitCode === null && started.child.signalCode === null) started.child.kill('SIGTERM');
        await started.exited;
      }),
    );
    await Promise.all(blockers.splice(0).map((blocker) => new Promise((resolve) => blocker.close(resolve))));
  });

  async function block(host: string) {
    const blocker = createServer((socket) => socket.destroy());
    blockers.push(blocker);
    await new Promise<void>((resolve) => blocker.listen({ host, port: otherPort, ipv6Only: true }, resolve));
  }

  for (const [taken, shown] of [
    ['127.0.0.1', '127.0.0.1'],
    ['::1', '[::1]'],
  ] as const) {
    test(`refuses to start when only ${shown}:${String(otherPort)} answers, naming the port and npm run dev`, async () => {
      await block(taken);
      const started = start(otherPort);
      spawned.push(started);
      expect(await exitCode(started)).toBe(1);
      expect(started.output()).toContain(`Something already answers on ${shown}:${String(otherPort)}.`);
      expect(started.output()).toContain('npm run dev');
    });
  }
});
