import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { FastifyReply, FastifyRequest } from 'fastify';

const header = 'x-request-id';

/**
 * A client id is reused only if it looks like an id: 1 to 200 ASCII letters,
 * digits and `_ . : + / = @ -`. That keeps spaces, quotes, commas and huge
 * values out of every log line and out of the calls we make to other
 * services. Two headers arrive joined as "a, b", which fails too.
 */
const validId = /^[\w.:+/=@-]{1,200}$/;

function sentId(req: IncomingMessage): string | undefined {
  const value = req.headers[header];
  const sent = Array.isArray(value) ? value.join(', ') : value;
  // An empty header means the client sent no id.
  return sent === '' ? undefined : sent;
}

/** Fastify's `genReqId`: the client's id if valid, otherwise a new UUID. */
export function genReqId(req: IncomingMessage): string {
  const sent = sentId(req);
  return sent !== undefined && validId.test(sent) ? sent : randomUUID();
}

/**
 * Sends the request's id back in the `X-Request-Id` response header. If the
 * client's id was replaced, logs what it sent (cut to 200 characters), so
 * the original isn't lost. Info, not warn: the client caused it, and anyone
 * can, so at warn it would bury real warnings.
 */
export function applyRequestId(request: FastifyRequest, reply: FastifyReply): void {
  void reply.header(header, request.id);
  const sent = sentId(request.raw);
  if (sent !== undefined && sent !== request.id) {
    request.log.info({ clientRequestId: sent.slice(0, 200) }, 'replaced invalid X-Request-Id');
  }
}
