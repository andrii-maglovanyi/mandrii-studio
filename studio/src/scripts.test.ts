import { execFile, execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleRequests, probeLoopback, readSettings, serverOptions } from '../scripts/serve-wifi.ts';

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

// add-owner-login design.md §12: specs/studio-site "The studio listens only on this machine".
const work = await mkdtemp(join(tmpdir(), 'studio-wifi-'));
afterAll(() => rm(work, { recursive: true, force: true }));

describe('npm run wifi', () => {
  const bin = join(work, 'bin');
  const log = join(work, 'commands.log');

  /** Runs the `wifi` script as npm does (`sh -c`), with `next`, `node` and `mkcert` replaced by stubs. */
  async function runWifi(env: Record<string, string> = {}, nextExit = 0) {
    await rm(log, { force: true });
    await writeFile(join(bin, 'next-exit'), String(nextExit));
    await promisify(execFile)('sh', ['-c', scripts.wifi ?? 'exit 1'], {
      cwd: work,
      // NODE_ENV as a developer's shell might have it: the script must override it.
      env: { PATH: `${bin}:/usr/bin:/bin`, NODE_ENV: 'development', ...env },
    }).catch(() => undefined);
    return (await readFile(log, 'utf8').catch(() => '')).trim().split('\n');
  }

  beforeAll(async () => {
    await mkdir(bin, { recursive: true });
    const record = (name: string, exit: string) =>
      `#!/bin/sh\necho "${name} $* | $STUDIO_DIST_DIR $NODE_ENV $NODE_EXTRA_CA_CERTS" >> "${log}"\nexit ${exit}\n`;
    await writeFile(join(bin, 'next'), record('next', `$(cat "${join(bin, 'next-exit')}")`));
    await writeFile(join(bin, 'node'), record('node', '0'));
    await writeFile(join(bin, 'mkcert'), '#!/bin/sh\n[ "$1" = "-CAROOT" ] && echo /mkcert-root\n');
    await Promise.all(['next', 'node', 'mkcert'].map((name) => chmod(join(bin, name), 0o755)));
  });

  it('builds, then serves, both into .next-wifi in production with mkcert’s root trusted', async () => {
    expect(await runWifi()).toEqual([
      'next build | .next-wifi production /mkcert-root/rootCA.pem',
      'node scripts/serve-wifi.ts | .next-wifi production /mkcert-root/rootCA.pem',
    ]);
  });

  it('keeps a NODE_EXTRA_CA_CERTS that is already set', async () => {
    expect(await runWifi({ NODE_EXTRA_CA_CERTS: '/given/ca.pem' })).toEqual([
      'next build | .next-wifi production /given/ca.pem',
      'node scripts/serve-wifi.ts | .next-wifi production /given/ca.pem',
    ]);
  });

  it('doesn’t serve when the build fails', async () => {
    expect(await runWifi({}, 1)).toEqual(['next build | .next-wifi production /mkcert-root/rootCA.pem']);
  });
});

describe('next.config.ts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function distDir(value: string | undefined) {
    vi.stubEnv('STUDIO_DIST_DIR', value);
    vi.resetModules();
    return (await import('../next.config.ts')).default.distDir;
  }

  it('builds into STUDIO_DIST_DIR', async () => {
    expect(await distDir('.next-wifi')).toBe('.next-wifi');
  });

  it('builds into .next without it', async () => {
    expect(await distDir(undefined)).toBe('.next');
  });
});

describe('the Wi-Fi server’s checks', () => {
  const studio = join(work, 'studio');
  const certs = join(studio, 'certs');
  const ca = join(work, 'rootCA.pem');
  const day = 24 * 60 * 60 * 1000;

  /** A self-signed certificate valid from now for one day, naming these DNS names. */
  function makeCertificate(dir: string, names: string[]) {
    const altNames = [...names.map((name) => `DNS:${name}`), 'IP:127.0.0.1'].join(',');
    // openssl from PATH: it lives in different places on macOS (Homebrew) and on CI.
    // eslint-disable-next-line sonarjs/no-os-command-from-path
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
      // A named curve: LibreSSL (macOS's /usr/bin/openssl) writes explicit parameters otherwise, which Chromium refuses.
      '-pkeyopt', 'ec_param_enc:named_curve', '-nodes',
      '-keyout', join(dir, 'studio-key.pem'), '-out', join(dir, 'studio.pem'), '-days', '1',
      '-subj', '/CN=localhost', '-addext', `subjectAltName=${altNames}`,
    ], { stdio: 'ignore' });
  }

  const env = (extra: Record<string, string | undefined> = {}) => ({
    STUDIO_HOST: 'MacBook-Pro.local',
    STUDIO_DIST_DIR: '.next-wifi',
    NODE_EXTRA_CA_CERTS: ca,
    ...extra,
  });
  const problems = (extra?: Record<string, string | undefined>, now = new Date()) => {
    const result = readSettings(env(extra), studio, now);
    return result.ok ? [] : result.problems;
  };

  beforeAll(async () => {
    await mkdir(certs, { recursive: true });
    await mkdir(join(studio, '.next-wifi'), { recursive: true });
    await writeFile(join(studio, '.next-wifi', 'BUILD_ID'), 'test');
    await writeFile(ca, 'not read, only checked for');
    makeCertificate(certs, ['localhost', 'macbook-pro.local']);
  });

  it('accept a complete setup, with its port, files and build folder', async () => {
    expect(readSettings(env({ PORT: '3208' }), studio, new Date())).toEqual({
      ok: true,
      settings: {
        host: 'macbook-pro.local',
        port: 3208,
        key: await readFile(join(certs, 'studio-key.pem'), 'utf8'),
        cert: await readFile(join(certs, 'studio.pem'), 'utf8'),
      },
    });
  });

  it('use port 3002 without PORT', () => {
    const result = readSettings(env(), studio, new Date());
    expect(result.ok && result.settings.port).toBe(3002);
  });

  it('refuse without the certificate files, naming both and the mkcert commands', () => {
    const result = readSettings(env(), join(work, 'nowhere'), new Date());
    const text = result.ok ? '' : result.problems.join('\n');
    expect(text).toContain('certs/studio.pem');
    expect(text).toContain('certs/studio-key.pem');
    expect(text).toContain('mkcert -install');
    expect(text).toContain('mkcert -cert-file certs/studio.pem -key-file certs/studio-key.pem MacBook-Pro.local localhost 127.0.0.1');
  });

  it('refuse without the key alone, naming it', async () => {
    const dir = join(work, 'no-key');
    await mkdir(join(dir, 'certs'), { recursive: true });
    await writeFile(join(dir, 'certs', 'studio.pem'), await readFile(join(certs, 'studio.pem')));
    const result = readSettings(env(), dir, new Date());
    const text = result.ok ? '' : result.problems.join('\n');
    expect(text).toMatch(/^Missing certs\/studio-key\.pem in /);
  });

  it('read the certificate from STUDIO_CERTS_DIR when set, as the live test does', async () => {
    const elsewhere = join(work, 'elsewhere');
    await mkdir(elsewhere, { recursive: true });
    makeCertificate(elsewhere, ['localhost', 'macbook-pro.local']);
    const result = readSettings(env({ STUDIO_CERTS_DIR: elsewhere }), studio, new Date());
    expect(result.ok && result.settings.cert).toBe(await readFile(join(elsewhere, 'studio.pem'), 'utf8'));
  });

  it('name STUDIO_CERTS_DIR’s files when they are missing', () => {
    const elsewhere = join(work, 'empty-certs');
    expect(problems({ STUDIO_CERTS_DIR: elsewhere }).join('\n')).toContain(`Missing ${elsewhere}/studio.pem and ${elsewhere}/studio-key.pem`);
  });

  it('refuse an expired certificate', () => {
    expect(problems({}, new Date(Date.now() + 2 * day)).join('\n')).toMatch(/certs\/studio\.pem expired/);
  });

  it('refuse a certificate not valid yet', () => {
    expect(problems({}, new Date(Date.now() - day)).join('\n')).toMatch(/certs\/studio\.pem isn’t valid until/);
  });

  it.each([
    ['localhost', ['macbook-pro.local']],
    ['MacBook-Pro.local', ['localhost']],
  ])('refuse a certificate without %s', async (missing, names) => {
    const dir = join(work, `without-${missing}`);
    await mkdir(join(dir, 'certs'), { recursive: true });
    makeCertificate(join(dir, 'certs'), names);
    await mkdir(join(dir, '.next-wifi'), { recursive: true });
    await writeFile(join(dir, '.next-wifi', 'BUILD_ID'), 'test');
    const result = readSettings(env(), dir, new Date());
    expect(result.ok ? '' : result.problems.join('\n')).toContain(`certs/studio.pem doesn’t name ${missing}`);
  });

  it.each([
    ['unset', undefined],
    ['unreadable', join(work, 'missing-root.pem')],
  ])('refuse an %s NODE_EXTRA_CA_CERTS', (_, value) => {
    expect(problems({ NODE_EXTRA_CA_CERTS: value }).join('\n')).toMatch(/NODE_EXTRA_CA_CERTS .*mkcert -CAROOT/);
  });

  it.each([undefined, '', 'evil.example/x', 'Mac Book.local', '-mac.local'])('refuse STUDIO_HOST %j', (value) => {
    expect(problems({ STUDIO_HOST: value }).join('\n')).toMatch(/^STUDIO_HOST must be/m);
  });

  it.each(['0', '70000', '3002.5', 'abc', ''])('refuse PORT %j', (value) => {
    expect(problems({ PORT: value })).toContain(`PORT must be a whole number from 1 to 65535, not ${JSON.stringify(value)}.`);
  });

  it('accept PORT 1 and 65535', () => {
    expect(problems({ PORT: '1' })).toEqual([]);
    expect(problems({ PORT: '65535' })).toEqual([]);
  });

  it('refuse without a build in STUDIO_DIST_DIR', () => {
    expect(problems({ STUDIO_DIST_DIR: '.next-other' }).join('\n')).toContain('No build in .next-other');
  });

  it('give Next production mode, the localhost name and the port, and listen on IPv4 and IPv6', () => {
    expect(serverOptions('/studio', 3208)).toEqual({
      next: { dev: false, dir: '/studio', hostname: 'localhost', port: 3208 },
      listen: { host: '::', port: 3208, ipv6Only: false },
    });
  });
});

// Second code review (2027-01-01): a rejected Next handler would leave the request open.
describe('the request handler', () => {
  function fakeResponse(headersSent = false) {
    return { headersSent, statusCode: 200, ended: false, destroyed: false, end() { this.ended = true; }, destroy() { this.destroyed = true; } };
  }
  const quiet = { error: () => undefined };

  it('answers 500 when Next rejects before answering', async () => {
    const response = fakeResponse();
    await handleRequests(() => Promise.reject(new Error('boom')), quiet)({} as never, response as never);
    expect(response).toMatchObject({ statusCode: 500, ended: true });
  });

  it('closes the connection when Next rejects after answering began', async () => {
    const response = fakeResponse(true);
    await handleRequests(() => Promise.reject(new Error('boom')), quiet)({} as never, response as never);
    expect(response).toMatchObject({ statusCode: 200, destroyed: true });
  });

  it('leaves a request Next handled alone', async () => {
    const response = fakeResponse();
    await handleRequests(() => Promise.resolve(), quiet)({} as never, response as never);
    expect(response).toMatchObject({ statusCode: 200, ended: false, destroyed: false });
  });
});

describe('the loopback probe', () => {
  const servers: Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  });

  async function listen(host: string, port = 0): Promise<number> {
    const server = createServer((socket) => socket.destroy());
    servers.push(server);
    await new Promise<void>((resolve) => server.listen({ host, port, ipv6Only: true }, resolve));
    const address = server.address();
    return typeof address === 'object' && address !== null ? address.port : 0;
  }

  it('finds nothing on a free port', async () => {
    const port = await listen('127.0.0.1');
    await new Promise((resolve) => servers.pop()?.close(resolve));
    expect(await probeLoopback(port)).toEqual([]);
  });

  it('finds a server on 127.0.0.1', async () => {
    expect(await probeLoopback(await listen('127.0.0.1'))).toEqual(['127.0.0.1']);
  });

  it('finds a server on [::1] alone', async () => {
    expect(await probeLoopback(await listen('::1'))).toEqual(['[::1]']);
  });
});
