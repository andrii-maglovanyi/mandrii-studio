import type { FastifyReply, FastifyRequest } from 'fastify';
import { sendProblem } from '../problem.js';
import type { RequestAuthentication } from './options.js';
import type { AuthStore } from './store.js';
import { hashToken, isTokenShape } from './tokens.js';

/** `Bearer <token>` (scheme in any case, RFC 6750 §2.1), or nothing usable. */
export function bearerToken(authorization: string | undefined): string | undefined {
  const match = /^bearer ([^ ]+)$/i.exec(authorization ?? '');
  const token = match?.[1];
  return token !== undefined && isTokenShape(token) ? token : undefined;
}

/** The real decision: a usable header, then a live session in the store. */
export function sessionCheck(store: AuthStore) {
  return async (authorization: string | undefined): Promise<RequestAuthentication> => {
    const token = bearerToken(authorization);
    if (token === undefined) return 'missing';
    return (await store.checkSession(hashToken(token))) ? 'valid' : 'invalid';
  };
}

/**
 * The `onRequest` hook of the /studio plugin (design.md §3): before the body
 * is parsed or validated. A store failure is thrown on to the error handler,
 * so it becomes a 5xx, never a 401.
 */
export function requireSession(authenticate: (authorization: string | undefined) => Promise<RequestAuthentication>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const result = await authenticate(request.headers.authorization);
    if (result === 'valid') return;
    // RFC 6750 §3: a token that was given but isn't accepted is invalid_token.
    void reply.header('WWW-Authenticate', result === 'invalid' ? 'Bearer error="invalid_token"' : 'Bearer');
    return sendProblem(reply, 401, 'Sign in to use this route.');
  };
}
