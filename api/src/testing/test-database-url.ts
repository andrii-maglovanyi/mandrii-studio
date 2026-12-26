import pg from 'pg';

export type TestDatabaseUrlResult = { ok: true; url: string; database: string } | { ok: false; error: string };

// URL hostnames keep IPv6 brackets ([::1]); pg's parsed host drops them (::1).
const loopbackHosts = new Set(['127.0.0.1', '[::1]', '::1', 'localhost']);

/**
 * Query parameters a test URL may carry. pg reads every other one as a
 * connection setting, and `host`, `port` and `options` win over the URL's
 * own: `…@127.0.0.1/x_test?host=prod.example.com` would connect to prod.
 */
const allowedParams = new Set(['sslmode']);

interface Target {
  host: string;
  port: string;
  database: string;
  params: string[];
}

function parse(value: string): Target | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') return undefined;
    return {
      // All loopback names reach the same server, so compare them as one.
      host: loopbackHosts.has(url.hostname) ? 'loopback' : url.hostname,
      port: url.port || '5432',
      // Decoded the way pg decodes it (decodeURI), so the name checked is
      // the name pg connects to. Throws URIError on malformed encoding.
      database: decodeURI(url.pathname.slice(1)),
      params: [...url.searchParams.keys()],
    };
  } catch {
    return undefined;
  }
}

/**
 * Where pg would really connect for this URL, read from pg's own parsing
 * (a Client doesn't connect until asked). DATABASE_URL may carry query
 * parameters such as ?host= that override the host it appears to name, so
 * comparing the visible parts alone could miss that both name one database.
 */
function connectsTo(url: string): { host: string; port: string; database: string } | undefined {
  try {
    const client = new pg.Client({ connectionString: url });
    return {
      host: loopbackHosts.has(client.host) ? 'loopback' : client.host,
      port: String(client.port),
      database: client.database ?? '',
    };
  } catch {
    // pg can't read it, so nothing can connect with it either.
    return undefined;
  }
}

/**
 * Tests empty and rebuild the database they're given, so they must only ever
 * get a test database: named `*_test`, on this machine, with no query
 * parameter that could redirect the connection, and not the one the app is
 * configured with. Messages never quote either URL: both hold a password.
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
  if (target.params.some((name) => !allowedParams.has(name))) {
    return { ok: false, error: 'TEST_DATABASE_URL may only have sslmode in its query string.' };
  }
  const app = appUrl ? connectsTo(appUrl) : undefined;
  const test = connectsTo(testUrl);
  if (app && test && app.host === test.host && app.port === test.port && app.database === test.database) {
    return {
      ok: false,
      error: 'DATABASE_URL and TEST_DATABASE_URL name the same database; tests would empty its tables.',
    };
  }
  return { ok: true, url: testUrl, database: target.database };
}
