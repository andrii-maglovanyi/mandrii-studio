import type { FastifyReply, FastifyRequest } from 'fastify';
import { sendProblem } from './problem.js';

/** The names the API answers to until the deploy change adds the public ones (add-owner-login design.md §13). */
const localNames = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** The Host header's name: lower-cased, with a trailing `:port` (1 to 65535) removed. Anything else stays, and fails the check. */
function nameOf(host: string): string {
  const lower = host.toLowerCase();
  const port = /:(\d{1,5})$/.exec(lower);
  if (port === null) return lower;
  const number = Number(port[1]);
  return number >= 1 && number <= 65535 ? lower.slice(0, port.index) : lower;
}

/**
 * Answers 421 unless the request's own Host header names this machine, so a
 * page that rebinds its DNS to 127.0.0.1 can't reach the API (specs/api-lifecycle
 * "The API answers only local host names"). It reads the raw header, never
 * `request.host`, which follows X-Forwarded-Host when trustProxy is on.
 */
export async function hostCheck(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> {
  const host = request.headers.host;
  if (host !== undefined && localNames.has(nameOf(host))) return undefined;
  // An async hook that replies returns the reply, so Fastify stops here.
  return sendProblem(reply, 421, 'This address is not served here.');
}
