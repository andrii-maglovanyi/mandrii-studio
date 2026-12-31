import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { operation, ownerSecurity } from '../openapi/operations.js';
import { bodyErrors, errors, json, noBody, problem, unauthorized } from '../openapi/responses.js';
import { sendProblem } from '../problem.js';
import type { AuthOptions } from './options.js';
import { SessionBody, SessionResponse, SignInLinkBody } from './schemas.js';

/** The largest valid body is well under 1 KiB; anything bigger gets 413 before it is parsed. */
const bodyLimit = 1024;

/**
 * Owner sign-in (add-owner-login design.md §1): request a link, use it for a
 * session, end the session. app.ts registers these under `/auth`.
 */
export const authRoutes: FastifyPluginCallbackTypebox<AuthOptions> = (app, _options, done) => {
  app.post(
    '/sign-in-links',
    {
      bodyLimit,
      schema: {
        ...operation('requestSignInLink', 'auth', 'Email the owner a sign-in link'),
        body: SignInLinkBody,
        response: {
          202: noBody("Accepted. When the address is the owner's, a link that works once for 15 minutes was emailed; any other address gets the same answer and no email."),
          ...errors({
            ...bodyErrors,
            503: "Sign-in by email is not set up, or the owner's email couldn't be sent. Nothing was sent; try again later.",
          }),
          429: {
            ...problem("Too many sign-in emails for the owner's address."),
            headers: { 'Retry-After': { type: 'integer', description: 'Seconds until another sign-in email can be sent.' } },
          },
        },
      },
    },
    async (_request, reply) => sendProblem(reply, 503, 'Sign-in by email is not set up.'),
  );

  app.post(
    '/sessions',
    {
      bodyLimit,
      schema: {
        ...operation('createSession', 'auth', 'Use a sign-in link and start a session'),
        body: SessionBody,
        response: {
          201: {
            ...json('The session. Send its token as `Authorization: Bearer <token>`.', SessionResponse),
            headers: { 'Cache-Control': { type: 'string', description: '`no-store`: the answer holds a credential.' } },
          },
          ...errors({ ...bodyErrors, 400: 'The token is missing or malformed, or the link is invalid, used or expired; the answer never says which.' }),
        },
      },
    },
    async (_request, reply) => sendProblem(reply, 503, 'Not available yet.'),
  );

  app.delete(
    '/session',
    {
      schema: {
        ...operation('endSession', 'auth', 'Sign out: end the current session'),
        security: ownerSecurity,
        response: { 204: noBody('The session has ended; its token no longer works.'), ...errors(), 401: unauthorized },
      },
    },
    async (_request, reply) => sendProblem(reply, 503, 'Not available yet.'),
  );
  done();
};
