export type TestDatabaseUrlResult = { ok: true; url: string } | { ok: false; error: string };

const loopbackHosts = new Set(['127.0.0.1', '[::1]', 'localhost']);

interface Target {
  host: string;
  port: string;
  database: string;
}

function parse(value: string): Target | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') return undefined;
  return {
    // All loopback names reach the same server, so compare them as one.
    host: loopbackHosts.has(url.hostname) ? 'loopback' : url.hostname,
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

/**
 * Tests empty and rebuild the database they're given, so they must only ever
 * get a test database: named `*_test`, on this machine, and not the one the
 * app is configured with. Messages never quote either URL: both hold a
 * password.
 */
export function checkTestDatabaseUrl(testUrl: string | undefined, appUrl: string | undefined): TestDatabaseUrlResult {
  if (!testUrl) {
    return { ok: false, error: 'TEST_DATABASE_URL is required (copy .env.example to .env, or set it).' };
  }
  const target = parse(testUrl);
  if (!target) {
    return { ok: false, error: 'TEST_DATABASE_URL must be a postgres:// or postgresql:// URL.' };
  }
  if (!target.database.endsWith('_test')) {
    return { ok: false, error: 'TEST_DATABASE_URL must name a database ending in _test.' };
  }
  if (target.host !== 'loopback') {
    return { ok: false, error: 'TEST_DATABASE_URL must point at a loopback host (127.0.0.1, ::1 or localhost).' };
  }
  const app = appUrl ? parse(appUrl) : undefined;
  if (app && app.host === target.host && app.port === target.port && app.database === target.database) {
    return {
      ok: false,
      error: 'DATABASE_URL and TEST_DATABASE_URL name the same database; tests would empty its tables.',
    };
  }
  return { ok: true, url: testUrl };
}
