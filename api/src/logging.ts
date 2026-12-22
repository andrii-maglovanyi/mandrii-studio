import type { FastifyServerOptions } from 'fastify';
import type { LogLevel, Mode } from './config.js';

/** The object form of Fastify's `logger` option (pino's options). */
type LoggerOptions = Exclude<FastifyServerOptions['logger'], boolean | undefined>;

/**
 * Header values that are credentials. Fastify doesn't log headers by
 * default, but a debug line like `request.log.info({ headers })` would, so
 * pino censors these paths before writing, at any level. `*.headers` covers
 * one level of nesting, such as `upstream.headers`.
 */
const credentialHeaders = ['authorization', 'cookie', 'set-cookie'];
// Bracket notation, because a dotted path can't hold the hyphen in set-cookie.
const redactPaths = credentialHeaders.flatMap((name) => [`headers["${name}"]`, `*.headers["${name}"]`]);

/** Logger options for `buildApp`: JSON lines in production and test. */
export function loggerOptions(_mode: Mode, level: LogLevel): LoggerOptions {
  return { level, redact: { paths: redactPaths, censor: '[Redacted]' } };
}
