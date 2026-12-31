import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { operation, ownerSecurity } from '../openapi/operations.js';
import { bodyErrors, errors, json, noBody, problem, unauthorized } from '../openapi/responses.js';
import { sendProblem } from '../problem.js';
import type { AuthOptions, RequestAuthentication } from './options.js';
import { SessionBody, SessionResponse, SignInLinkBody } from './schemas.js';
import { realResendUrl } from '../contact/notify.js';
import { isOwnerAddress, sendSignInEmail } from './email.js';
import { bearerToken, requireSession } from './session-check.js';
import { hashToken, newToken } from './tokens.js';

/** The largest valid body is well under 1 KiB; anything bigger gets 413 before it is parsed. */
const bodyLimit = 1024;

/** What app.ts passes besides the auth options: the same session check /studio uses. */
export interface AuthRouteOptions extends AuthOptions {
  authenticate: (authorization: string | undefined) => Promise<RequestAuthentication>;
}

/**
 * Owner sign-in (add-owner-login design.md §1): request a link, use it for a
 * session, end the session. app.ts registers these under `/auth`.
 */
export const authRoutes: FastifyPluginCallbackTypebox<AuthRouteOptions> = (app, options, done) => {
  const { store, signIn } = options;
  const email = { url: options.urls?.resend ?? realResendUrl, timeoutMs: options.emailTimeoutMs ?? 5_000 };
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
    async (request, reply) => {
      if (!signIn) return sendProblem(reply, 503, 'Sign-in by email is not set up.');
      // Another address gets the same 202 and nothing is sent (design.md §4).
      if (!isOwnerAddress(signIn, request.body.email)) return reply.code(202).send();
      const token = newToken();
      await store.makeLink(hashToken(token));
      // From configuration only, never from Host; the token in the fragment never reaches a server log.
      const result = await sendSignInEmail(signIn, email, `${signIn.studioUrl}/sign-in/link#${token}`);
      if (!result.sent) {
        // A link nobody received must not work.
        await store.deleteLink(hashToken(token));
        request.log.warn({ service: 'email', outcome: result.outcome }, 'sign-in email not sent');
        return sendProblem(reply, 503, "The sign-in email couldn't be sent. Try again later.");
      }
      return reply.code(202).send();
    },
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
    async (request, reply) => {
      const token = newToken();
      // One answer for unknown, used and expired: it never says which (design.md §4).
      const session = await store.useLink(hashToken(request.body.token), hashToken(token));
      if (!session) return sendProblem(reply, 400, 'This sign-in link is invalid, used or expired.');
      return reply.code(201).header('Cache-Control', 'no-store').send({ token, expiresAt: session.expiresAt.toISOString() });
    },
  );

  app.delete(
    '/session',
    {
      schema: {
        ...operation('endSession', 'auth', 'Sign out: end the current session'),
        security: ownerSecurity,
        response: { 204: noBody('The session has ended; its token no longer works.'), ...errors(), 401: unauthorized },
      },
      onRequest: requireSession(options.authenticate),
    },
    async (request, reply) => {
      // The hook accepted the header, so it holds a token.
      const token = bearerToken(request.headers.authorization);
      if (token !== undefined) await store.endSession(hashToken(token));
      return reply.code(204).send();
    },
  );
  done();
};
