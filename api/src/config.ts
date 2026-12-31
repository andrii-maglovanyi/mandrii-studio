import { isEmail } from './contact/email.js';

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
  contact: ContactConfig;
  /** Unset outside production when neither sign-in variable is set: sign-in by email is off. */
  signIn?: SignInConfig;
}

/** Owner sign-in by email (add-owner-login). The email is sent with the contact form's Resend key and sender. */
export interface SignInConfig {
  /** The only address a sign-in link is sent to. */
  ownerEmail: string;
  /** The studio's origin, lower-cased, no trailing slash; every sign-in link starts with it. */
  studioUrl: string;
}

export interface ContactConfig {
  turnstileSecretKey: string;
  /** Unset outside production when none of the email variables is set. */
  email?: { apiKey: string; from: string; to: string };
  /** Unset outside production when neither Telegram variable is set. */
  telegram?: { botToken: string; chatId: string };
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

/** Cloudflare's published test secrets: always pass, always fail, token already spent. */
export const turnstileTestSecrets: readonly string[] = [
  '1x0000000000000000000000000000000AA',
  '2x0000000000000000000000000000000AA',
  '3x0000000000000000000000000000000AA',
];
const alwaysPassSecret = '1x0000000000000000000000000000000AA';

// Whitespace or a control character (C0, DEL, C1). A pasted line break would
// otherwise end up in a URL or a header.
const unsafeCharacter = /[\s\p{Cc}]/u;
// CONTACT_EMAIL_FROM may hold plain spaces in its "Name <address>" form; its
// format check below decides where they can go.
const unsafeInSender = /[^\S ]|\p{Cc}/u;
const senderName = "[A-Za-z0-9._'&-]+(?: [A-Za-z0-9._'&-]+)*";
const senderPattern = new RegExp(`^${senderName} <(.+)>$`, 'u');

function isSender(value: string): boolean {
  const address = senderPattern.exec(value)?.[1] ?? value;
  return isEmail(address);
}

const emailVariables = ['RESEND_API_KEY', 'CONTACT_EMAIL_FROM', 'CONTACT_EMAIL_TO'] as const;
const telegramVariables = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'] as const;

/**
 * The contact form's six variables (design.md §6). Messages name the
 * variable and never quote its value: three of them are secrets.
 */
function readContact(
  env: Record<string, string | undefined>,
  mode: Mode,
  errors: string[],
): ContactConfig | undefined {
  const production = mode === 'production';
  const before = errors.length;
  const read = (name: string): string | undefined => {
    const value = env[name] || undefined;
    if (value === undefined) {
      if (production) errors.push(`${name} is required in production.`);
      return undefined;
    }
    const unsafe = name === 'CONTACT_EMAIL_FROM' ? unsafeInSender : unsafeCharacter;
    if (unsafe.test(value)) {
      errors.push(`${name} must not contain whitespace or control characters.`);
      return undefined;
    }
    return value;
  };

  const turnstile = read('TURNSTILE_SECRET_KEY');
  if (production && turnstile !== undefined && turnstileTestSecrets.includes(turnstile)) {
    errors.push("TURNSTILE_SECRET_KEY must not be one of Cloudflare's test secrets in production.");
  }
  const [apiKey, from, to] = emailVariables.map(read);
  if (from !== undefined && !isSender(from)) {
    errors.push('CONTACT_EMAIL_FROM must be an email address, alone or as "Name <address>".');
  }
  if (to !== undefined && !isEmail(to)) errors.push('CONTACT_EMAIL_TO must be an email address.');
  const [botToken, chatId] = telegramVariables.map(read);
  // BotFather's shape. The token is part of the Bot API URL path, so `/`,
  // `?`, `#` or `%` in a mistyped one would quietly change the request.
  if (botToken !== undefined && !/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
    errors.push('TELEGRAM_BOT_TOKEN must be digits, a colon, then letters, digits, "_" or "-", as BotFather gives it.');
  }

  // Outside production a group is all or nothing: part of one is a mistake.
  const partial = (names: readonly string[], kind: string) => {
    const missing = names.filter((name) => !env[name]);
    if (missing.length === 0 || missing.length === names.length) return;
    for (const name of missing) errors.push(`${name} is required when the other ${kind} variables are set.`);
  };
  if (!production) {
    partial(emailVariables, 'email');
    partial(telegramVariables, 'Telegram');
  }

  if (errors.length > before) return undefined;
  return {
    turnstileSecretKey: turnstile ?? alwaysPassSecret,
    ...(apiKey && from && to ? { email: { apiKey, from, to } } : {}),
    ...(botToken && chatId ? { telegram: { botToken, chatId } } : {}),
  };
}

const signInVariables = ['OWNER_EMAIL', 'STUDIO_URL'] as const;

/**
 * An origin only: the links are built from it, so a path, query, fragment or
 * user name would end up in every link. Plain http is allowed outside
 * production, for the laptop alone on 127.0.0.1.
 */
function readStudioUrl(value: string, production: boolean): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const schemes = production ? ['https:'] : ['http:', 'https:'];
  const plain = url.pathname === '/' && url.search === '' && url.hash === '' && url.username === '' && url.password === '';
  // A space is percent-encoded by URL; the raw value must have none.
  if (!schemes.includes(url.protocol) || !plain || unsafeCharacter.test(value) || value.includes('?') || value.includes('#')) return undefined;
  return url.origin;
}

/** Outside production the pair is all or nothing, and it needs the email variables. */
function checkDevelopmentSignIn(env: Record<string, string | undefined>, errors: string[]): void {
  const ownerEmail = Boolean(env.OWNER_EMAIL);
  const studioUrl = Boolean(env.STUDIO_URL);
  if (ownerEmail === studioUrl) {
    if (ownerEmail) for (const name of emailVariables) if (!env[name]) errors.push(`${name} is required when OWNER_EMAIL and STUDIO_URL are set.`);
    return;
  }
  errors.push(ownerEmail ? 'STUDIO_URL is required when OWNER_EMAIL is set.' : 'OWNER_EMAIL is required when STUDIO_URL is set.');
}

function checkSignInPresence(env: Record<string, string | undefined>, production: boolean, errors: string[]): void {
  if (!production) {
    checkDevelopmentSignIn(env, errors);
    return;
  }
  for (const name of signInVariables) if (!env[name]) errors.push(`${name} is required in production.`);
}

/** OWNER_EMAIL, never quoted: it is the address a sign-in link goes to. */
function readOwnerEmail(value: string | undefined, errors: string[]): string | undefined {
  if (!value) return undefined;
  if (isEmail(value)) return value;
  errors.push('OWNER_EMAIL must be an email address.');
  return undefined;
}

function readStudioOrigin(value: string | undefined, production: boolean, errors: string[]): string | undefined {
  if (!value) return undefined;
  const origin = readStudioUrl(value, production);
  if (origin !== undefined) return origin;
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- names the schemes the check accepts; plain http is allowed only outside production
  const schemes = production ? 'https://' : 'http:// or https://';
  errors.push(`STUDIO_URL must be an ${schemes} address with no path, query or fragment.`);
  return undefined;
}

/** OWNER_EMAIL and STUDIO_URL; nothing when sign-in by email is off or a value is wrong. */
function readSignIn(env: Record<string, string | undefined>, mode: Mode, errors: string[]): { signIn?: SignInConfig } {
  const production = mode === 'production';
  checkSignInPresence(env, production, errors);
  const ownerEmail = readOwnerEmail(env.OWNER_EMAIL, errors);
  const studioUrl = readStudioOrigin(env.STUDIO_URL, production, errors);
  return ownerEmail && studioUrl ? { signIn: { ownerEmail, studioUrl } } : {};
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

  const contact = readContact(env, mode, errors);
  const signIn = readSignIn(env, mode, errors);

  if (errors.length > 0 || host === undefined || !oneOf(logLevels, level) || !database.ok || !contact) {
    return { ok: false, errors };
  }
  return { ok: true, config: { mode, port, host, logLevel: level, databaseUrl: database.url, contact, ...signIn } };
}
