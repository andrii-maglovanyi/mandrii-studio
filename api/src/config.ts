const modes = ['development', 'production', 'test'] as const;
const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

export type Mode = (typeof modes)[number];
export type LogLevel = (typeof logLevels)[number];

export interface Config {
  mode: Mode;
  port: number;
  host: string;
  logLevel: LogLevel;
  databaseUrl: string;
}

/**
 * DATABASE_URL holds the database password, so its messages never quote it,
 * unlike the other variables. Required in every mode: a default would put a
 * password in the code. Exported for `npm run migrate`, which reads only it.
 */
export function checkDatabaseUrl(value: string | undefined): { ok: true; url: string } | { ok: false; error: string } {
  if (!value) return { ok: false, error: 'DATABASE_URL is required.' };
  let protocol: string;
  try {
    protocol = new URL(value).protocol;
  } catch {
    protocol = '';
  }
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') {
    return { ok: false, error: 'DATABASE_URL must be a postgres:// or postgresql:// URL.' };
  }
  return { ok: true, url: value };
}

export type ConfigResult = { ok: true; config: Config } | { ok: false; errors: string[] };

function oneOf<T extends string>(allowed: readonly T[], value: string): value is T {
  return (allowed as readonly string[]).includes(value);
}

/**
 * Reads and checks every environment variable the API uses, and reports all
 * problems at once so a bad deploy is fixed in one go. Empty values count as
 * unset: `PORT=` would otherwise become port 0 (a random port) and `HOST=`
 * would listen on all interfaces. Outside production, loopback:3000 is the
 * default, because the write endpoints have no auth yet. Production has no
 * defaults: a server on a default nobody configured is one nothing can reach.
 */
export function readConfig(env: Record<string, string | undefined>): ConfigResult {
  const errors: string[] = [];

  const rawMode = env.NODE_ENV || 'development';
  const mode: Mode = oneOf(modes, rawMode) ? rawMode : 'development';
  if (!oneOf(modes, rawMode)) {
    errors.push(`NODE_ENV must be one of ${modes.join(', ')}, got "${rawMode}".`);
  }
  const defaults = mode === 'production' ? undefined : { port: '3000', host: '127.0.0.1' };

  const rawPort = env.PORT || defaults?.port;
  let port = 0;
  if (rawPort === undefined) {
    errors.push('PORT is required in production.');
  } else {
    // Plain digits only: Number() alone turns " " into 0 (a random port)
    // and accepts 1e3, 0x50, 3000.0 and +80.
    port = /^\d+$/.test(rawPort) ? Number(rawPort) : Number.NaN;
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      errors.push(`PORT must be an integer from 0 to 65535, got "${rawPort}".`);
    }
  }

  const host = env.HOST || defaults?.host;
  if (host === undefined) errors.push('HOST is required in production.');
  else if (host.trim() === '') errors.push('HOST must not be blank.');
  else if (host.trim() !== host) errors.push(`HOST must not have spaces around it, got "${host}".`);

  const rawLevel = env.LOG_LEVEL || 'info';
  const level = rawLevel.toLowerCase();
  if (!oneOf(logLevels, level)) {
    errors.push(`LOG_LEVEL must be one of ${logLevels.join(', ')}, got "${rawLevel}".`);
  }

  const database = checkDatabaseUrl(env.DATABASE_URL);
  if (!database.ok) errors.push(database.error);

  if (errors.length > 0 || host === undefined || !oneOf(logLevels, level) || !database.ok) {
    return { ok: false, errors };
  }
  return { ok: true, config: { mode, port, host, logLevel: level, databaseUrl: database.url } };
}
