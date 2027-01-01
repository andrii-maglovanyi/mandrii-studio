// The studio on the home Wi-Fi (add-owner-login design.md §12): the production build over
// HTTPS on every address of this Mac, so the phone can reach it. `npm run wifi -w studio`
// builds into .next-wifi and then runs this file with Node's type stripping. It checks its
// setup first and exits 1 with what to fix; the checks are exported for the tests.
import { X509Certificate } from 'node:crypto';
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import { isPlainHostName } from '../src/host-name.ts';

export type Settings = { host: string; port: number; key: string; cert: string };
export type SettingsResult = { ok: true; settings: Settings } | { ok: false; problems: string[] };

const mkcertSteps = [
  '  mkcert -install',
  '  mkcert -cert-file certs/studio.pem -key-file certs/studio-key.pem MacBook-Pro.local localhost 127.0.0.1',
  '(from studio/, with your Mac’s own name for MacBook-Pro.local)',
].join('\n');

function readable(path: string): boolean {
  try {
    accessSync(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * What's wrong with the certificate files in `certsDir` (relative to `dir`, or absolute), for
 * these host names.
 */
function certificateProblems(dir: string, certsDir: string, names: string[], now: Date): { problems: string[]; key: string; cert: string } {
  const certFile = `${certsDir}/studio.pem`;
  const keyFile = `${certsDir}/studio-key.pem`;
  const missing = [certFile, keyFile].filter((file) => !existsSync(resolve(dir, file)));
  if (missing.length > 0) {
    return { problems: [`Missing ${missing.join(' and ')} in ${dir}. Make them with:\n${mkcertSteps}`], key: '', cert: '' };
  }
  const cert = readFileSync(resolve(dir, certFile), 'utf8');
  const key = readFileSync(resolve(dir, keyFile), 'utf8');
  let x509: X509Certificate;
  try {
    x509 = new X509Certificate(cert);
  } catch (error) {
    return { problems: [`${certFile} isn’t a certificate (${(error as Error).message}). Make a new one with:\n${mkcertSteps}`], key, cert };
  }
  const problems: string[] = [];
  if (now > x509.validToDate) problems.push(`${certFile} expired on ${x509.validTo}. Make a new one with:\n${mkcertSteps}`);
  if (now < x509.validFromDate) problems.push(`${certFile} isn’t valid until ${x509.validFrom}. Check the Mac’s clock.`);
  for (const name of names) {
    // Only the certificate's DNS names count, never its subject: browsers ignore the subject.
    if (x509.checkHost(name, { subject: 'never' }) === undefined) {
      problems.push(`${certFile} doesn’t name ${name}. Make a new one with:\n${mkcertSteps}`);
    }
  }
  return { problems, key, cert };
}

/**
 * Reads and checks the Wi-Fi server's setup from its environment and the studio folder:
 * `STUDIO_HOST`, `PORT` (3002 by default), `NODE_EXTRA_CA_CERTS`, the certificate files in
 * `certs/` (`STUDIO_CERTS_DIR`, for the live test's throwaway certificate, so it never replaces
 * the owner's) and the build in `STUDIO_DIST_DIR`. Every problem found comes back, each saying what to fix.
 */
export function readSettings(env: Readonly<Record<string, string | undefined>>, dir: string, now: Date): SettingsResult {
  const problems: string[] = [];

  const given = env.STUDIO_HOST;
  const hostOk = given !== undefined && isPlainHostName(given);
  if (!hostOk) {
    const what = given === undefined ? 'it is unset' : `not ${JSON.stringify(given)}`;
    problems.push(`STUDIO_HOST must be this Mac’s network name, such as MacBook-Pro.local (System Settings > General > Sharing > Local hostname); ${what}.`);
  }

  const portText = env.PORT ?? '3002';
  const port = /^\d+$/.test(portText) ? Number(portText) : Number.NaN;
  if (!(port >= 1 && port <= 65535)) problems.push(`PORT must be a whole number from 1 to 65535, not ${JSON.stringify(portText)}.`);

  const ca = env.NODE_EXTRA_CA_CERTS;
  if (ca === undefined || !readable(ca)) {
    const what = ca === undefined ? 'it is unset' : `${JSON.stringify(ca)} can’t be read`;
    problems.push(`NODE_EXTRA_CA_CERTS must name mkcert’s root certificate, so Next’s own requests trust the studio; npm run wifi sets it to "$(mkcert -CAROOT)/rootCA.pem". Now ${what}.`);
  }

  const certs = certificateProblems(dir, env.STUDIO_CERTS_DIR ?? 'certs', hostOk ? ['localhost', given] : ['localhost'], now);
  problems.push(...certs.problems);

  // The same folder next.config.ts builds into.
  const distDir = env.STUDIO_DIST_DIR ?? '.next';
  if (!existsSync(join(dir, distDir, 'BUILD_ID'))) problems.push(`No build in ${distDir}: run npm run wifi -w studio, which builds first.`);

  if (problems.length > 0 || !hostOk) return { ok: false, problems };
  return { ok: true, settings: { host: given.toLowerCase(), port, key: certs.key, cert: certs.cert } };
}

/**
 * Next's custom-server options and the listening address. `hostname` and `port` are where
 * Next fetches a Server Action's redirect target from (otherwise localhost:3000, the API);
 * `::` without `ipv6Only` takes IPv4 and IPv6 alike on macOS.
 */
export function serverOptions(dir: string, port: number) {
  return {
    next: { dev: false, dir, hostname: 'localhost', port },
    listen: { host: '::', port, ipv6Only: false },
  };
}

/**
 * The HTTPS server's request listener around Next's handler. A rejection is logged, and the
 * request answered 500, or its connection closed if the answer had begun, so nothing hangs.
 */
export function handleRequests(handle: (request: IncomingMessage, response: ServerResponse) => Promise<void>, log: Pick<Console, 'error'> = console) {
  return (request: IncomingMessage, response: ServerResponse): Promise<void> =>
    handle(request, response).catch((error: unknown) => {
      log.error('The studio couldn’t answer a request:', error);
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.statusCode = 500;
      response.end();
    });
}

/** Whether something accepts a TCP connection on host:port. */
function answers(host: string, port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect({ host, port, timeout: 1_000 });
    const finish = (result: boolean) => {
      socket.destroy();
      done(result);
    };
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

/**
 * The loopback addresses where something already answers on this port. On macOS a `::`
 * socket still binds while `npm run dev` holds 127.0.0.1 or [::1], and the Mac would then
 * reach the other server, so the Wi-Fi server refuses to start instead.
 */
export async function probeLoopback(port: number): Promise<string[]> {
  const hosts = [
    ['127.0.0.1', '127.0.0.1'],
    ['::1', '[::1]'],
  ] as const;
  const results = await Promise.all(hosts.map(([host]) => answers(host, port)));
  return hosts.filter((_, i) => results[i]).map(([, shown]) => shown);
}

function fail(problems: string[]): never {
  console.error(`The studio’s Wi-Fi server didn’t start:\n\n${problems.join('\n\n')}`);
  process.exit(1);
}

async function main() {
  const dir = resolve(import.meta.dirname, '..');
  const result = readSettings(process.env, dir, new Date());
  if (!result.ok) fail(result.problems);
  const { host, port, key, cert } = result.settings;

  const taken = await probeLoopback(port);
  if (taken.length > 0) {
    const addresses = taken.map((address) => address + ':' + String(port)).join(' and ');
    fail([`Something already answers on ${addresses}. Stop it first (npm run dev -w studio also uses port 3002), or set PORT to another port.`]);
  }

  const options = serverOptions(dir, port);
  const { default: next } = await import('next');
  const app = next(options.next);
  await app.prepare();
  const handle = app.getRequestHandler();
  const listener = handleRequests(handle);
  const server = createServer({ key, cert }, (request, response) => void listener(request, response));
  server.once('error', (error) => fail([`Couldn’t listen on port ${String(port)}: ${error.message}`]));
  server.listen(options.listen, () => {
    console.log(`The studio is on https://${host}:${String(port)} (Ctrl+C stops it).`);
  });

  const stop = () => {
    server.close();
    server.closeAllConnections();
    void app.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (import.meta.main) await main();
