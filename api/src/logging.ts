import type { FastifyRequest, FastifyServerOptions } from 'fastify';
import type { LogLevel, Mode } from './config.js';
import { pathOf } from './problem.js';

/** The object form of Fastify's `logger` option (pino's options). */
type LoggerOptions = Exclude<FastifyServerOptions['logger'], boolean | undefined>;

/**
 * Header values that are credentials. Fastify doesn't log headers by
 * default, but a debug line like `request.log.info({ headers })` would, so
 * pino censors these paths before writing, at any level. `*.headers` covers
 * one level of nesting, such as `upstream.headers`.
 */
const credentialHeaders = ['authorization', 'cookie', 'set-cookie'];
/**
 * Fields of pg's DatabaseError that can hold stored values or SQL text:
 * `detail` ("Key (slug)=(hello) already exists.", "Failing row contains
 * (…, ann@example.com, …)"), `where` and `internalQuery`. The message, code,
 * constraint, table and column stay; they're enough to debug.
 */
const databaseErrorFields = ['detail', 'where', 'internalQuery'];
const redactPaths = [
  // Bracket notation, because a dotted path can't hold the hyphen in set-cookie.
  ...credentialHeaders.flatMap((name) => [`headers["${name}"]`, `*.headers["${name}"]`]),
  ...databaseErrorFields.map((field) => `err.${field}`),
];

/**
 * Fastify's default `req` serializer, except `url` is the path without its
 * query string: query strings can hold tokens, emails and search terms.
 * pino applies it to any logged property named `req`, not only Fastify's
 * request, so it assumes nothing: a throw here would turn a log call into a
 * 500. Fields that aren't there, or have the wrong type, are left out.
 */
function serializeRequest(value: FastifyRequest) {
  try {
    return readRequest(value);
  } catch {
    // A getter or proxy threw: log nothing about it rather than fail the request.
    return {};
  }
}

function readRequest(value: FastifyRequest) {
  // Typed as Fastify's request for the option's signature, but checked as unknown.
  const raw: unknown = value;
  if (typeof raw !== 'object' || raw === null) return {};
  const request = raw as Partial<Record<'method' | 'url' | 'host' | 'ip', unknown>> & {
    socket?: { remotePort?: unknown };
  };
  const text = (field: unknown) => (typeof field === 'string' ? field : undefined);
  const url = text(request.url);
  const port = request.socket?.remotePort;
  return {
    method: text(request.method),
    url: url === undefined ? undefined : pathOf(url),
    host: text(request.host),
    remoteAddress: text(request.ip),
    remotePort: typeof port === 'number' ? port : undefined,
  };
}

/**
 * Logger options for `buildApp`: JSON lines in production and test, short
 * readable lines in development. pino-pretty is a devDependency and is only
 * loaded here, in a worker thread, so production never needs it.
 */
export function loggerOptions(mode: Mode, level: LogLevel): LoggerOptions {
  const options: LoggerOptions = {
    level,
    redact: { paths: redactPaths, censor: '[Redacted]' },
    serializers: { req: serializeRequest },
  };
  if (mode !== 'development') return options;
  return {
    ...options,
    transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } },
  };
}
