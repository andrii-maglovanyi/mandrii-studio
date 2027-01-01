import { STATUS_CODES } from 'node:http';
import type {
  FastifyError,
  FastifyInstance,
  FastifyReply,
  FastifySchemaValidationError,
  FastifyServerOptions,
  FastifyRequest,
} from 'fastify';
import { type Static, Type } from 'typebox';
import { applyRequestId } from './request-id.js';

/** One invalid field in a problem's `errors`. */
export const FieldErrorResponse = Type.Object(
  {
    /** Field name, or "" when the whole body is invalid. */
    field: Type.String(),
    message: Type.String(),
  },
  { additionalProperties: false },
);

/**
 * RFC 9457 problem details: the body of every error. Routes declare it for
 * their error responses (openapi/responses.ts), so the serializer writes
 * exactly these members; one this schema doesn't list is dropped, and a
 * missing required one makes the serializer fail with a 500.
 */
export const ProblemResponse = Type.Object(
  {
    type: Type.String(),
    title: Type.String(),
    status: Type.Integer(),
    detail: Type.String(),
    /** Path of the request that failed, without its query string. */
    instance: Type.String(),
    /** Same as the X-Request-Id header and the logs' `requestId` (an RFC 9457 extension member). */
    requestId: Type.String(),
    errors: Type.Optional(Type.Array(FieldErrorResponse)),
  },
  { additionalProperties: false },
);

export type FieldError = Static<typeof FieldErrorResponse>;

export type Problem = Static<typeof ProblemResponse>;

/** Request path without the query string, which can hold tokens. */
export function pathOf(url: string): string {
  // split always returns a non-empty array, so [0] is always a string.
  return url.split('?', 1)[0]!;
}

export function sendProblem(
  reply: FastifyReply,
  status: number,
  detail: string,
  errors?: FieldError[],
): FastifyReply {
  const problem: Problem = {
    type: 'about:blank',
    title: STATUS_CODES[status] ?? 'Error',
    status,
    detail,
    instance: pathOf(reply.request.url),
    requestId: reply.request.id,
    ...(errors ? { errors } : {}),
  };
  return reply.code(status).type('application/problem+json').send(problem);
}

const noNulMessage = 'must not contain the NUL (U+0000) character';

// Ajv reports a failed `pattern` with the regex itself; say what it means instead.
const visibleNoNulMessage = 'must have a visible character and no NUL (U+0000) character';
/** Said when a page cursor is malformed, by the schema or when it doesn't decode. */
export const cursorMessage = 'must be a cursor returned as nextCursor';

/**
 * List query parameters: their readable message replaces Ajv's for any failure
 * (a pattern, a length, or an array when sent twice), not only a pattern.
 */
const queryParameters = new Set(['limit', 'cursor', 'tag', 'q']);

const slugMessage = 'must be lowercase letters a-z, digits and single hyphens, not starting or ending with a hyphen';

const patternMessages: Record<string, string> = {
  title: visibleNoNulMessage,
  body: noNulMessage,
  slug: slugMessage,
  // POST /contact (contact/schemas.ts).
  name: visibleNoNulMessage,
  message: visibleNoNulMessage,
  email: 'must be an email address such as ann@example.com',
  turnstileToken: noNulMessage,
  referenceCode: noNulMessage,
  // Post lists (posts/schemas.ts PageQuery and StudioPostQuery).
  limit: 'must be a whole number from 1 to 100',
  cursor: cursorMessage,
  tag: slugMessage,
  // The studio search (posts/schemas.ts StudioPostQuery).
  q: 'must be 1 to 100 characters with a visible character and no NUL (U+0000) character',
};

function fieldOf(error: FastifySchemaValidationError): string {
  const params = error.params;
  if (error.keyword === 'required' && typeof params.missingProperty === 'string') {
    return params.missingProperty;
  }
  if (error.keyword === 'additionalProperties' && typeof params.additionalProperty === 'string') {
    return params.additionalProperty;
  }
  return error.instancePath.replace(/^\//, '').replaceAll('/', '.');
}

function messageOf(error: FastifySchemaValidationError, field: string): string {
  if (error.keyword === 'required') return 'is required';
  if (error.keyword === 'additionalProperties') return 'is not an allowed field';
  if (error.keyword === 'minProperties') return 'must include at least one field to change';
  // A value outside a list, such as the studio list's `status` (design.md §1).
  if (error.keyword === 'enum') return `must be one of: ${(error.params.allowedValues as string[]).join(', ')}`;
  if (error.keyword === 'pattern' && patternMessages[field]) return patternMessages[field];
  // A list query parameter that is too long, sent twice (an array) or doesn't
  // match gets the same readable message (posts/schemas.ts).
  if (queryParameters.has(field) && patternMessages[field]) return patternMessages[field];
  // A tag name in the list: the only pattern on an array item.
  if (error.keyword === 'pattern' && field.startsWith('tags.')) return noNulMessage;
  return error.message ?? 'is invalid';
}

/** Most entries a problem's `errors` list holds; far above what a form needs. */
const maxFieldErrors = 20;

/** Longest field name an entry shows; the client chooses unknown names. */
const maxFieldNameLength = 200;

/**
 * One entry per invalid field: the first Ajv error for that field wins.
 * Fields are told apart by their full name, then shown cut to 200 characters.
 */
export function toFieldErrors(validation: FastifySchemaValidationError[]): FieldError[] {
  const byField = new Map<string, FieldError>();
  for (const error of validation) {
    const field = fieldOf(error);
    if (!byField.has(field)) {
      byField.set(field, { field: field.slice(0, maxFieldNameLength), message: messageOf(error, field) });
    }
  }
  return [...byField.values()];
}

/**
 * The one log line for a 4xx: the client's mistake, a normal event. It's
 * short, and its size doesn't grow with the request (no stack, no list of
 * invalid fields). Called from every path that answers with a 4xx.
 */
function logRejected(
  request: FastifyRequest,
  status: number,
  details: { code?: string; invalidFields?: number } = {},
): void {
  request.log.info({ status, path: pathOf(request.url), ...details }, 'request rejected');
}

/**
 * For a 4xx a route decides itself (a missing post, a taken slug): logs the
 * rejection, then sends the problem. `sendProblem` doesn't log, because
 * validation and Fastify's own errors are already logged by `onError`.
 * A route that checked several fields itself passes their errors, and the
 * log line carries only how many there are.
 */
export function sendRejectedProblem(
  reply: FastifyReply,
  status: number,
  detail: string,
  errors?: FieldError[],
): FastifyReply {
  logRejected(reply.request, status, errors ? { invalidFields: errors.length } : {});
  return sendProblem(reply, status, detail, errors);
}

/** Framework errors Fastify sends before routing, and the detail each gets. */
// Maps, not objects: an object lookup would also find inherited names such
// as `constructor` or `__proto__` and return a function or object.
const frameworkErrorDetails = new Map([
  ['FST_ERR_BAD_URL', 'The request URL is malformed.'],
  ['FST_ERR_MAX_PARAM_LENGTH', 'The request URL is too long.'],
]);

/**
 * Errors Fastify raises before routing: a URL that won't decode (400), a
 * parameter over the length limit (414), a failing async route constraint
 * (500). They never reach `onError`, so this handler logs them. The detail
 * comes from the code, because Fastify's messages quote the raw URL.
 */
export const frameworkErrorHandler: NonNullable<FastifyServerOptions['frameworkErrors']> = (
  error,
  request,
  reply,
) => {
  // onRequest hooks don't run on this path, but request.id is already set.
  applyRequestId(request, reply);
  const given = error.statusCode;
  const status = given !== undefined && given >= 400 && given < 600 ? given : 500;
  if (status >= 500) {
    request.log.error({ err: error, status, path: pathOf(request.url) }, 'request failed');
    void sendProblem(reply, status, 'The server failed to handle the request.');
    return;
  }
  logRejected(request, status, { code: error.code });
  void sendProblem(reply, status, frameworkErrorDetails.get(error.code) ?? genericClientDetail);
};

/**
 * The one place that maps an error to an HTTP status. setErrorHandler sends
 * it and the onError hook logs it, so the two can't disagree. An error's own
 * statusCode is only a suggestion: 4xx is kept, anything else becomes 500.
 */
export function statusFor(error: FastifyError): number {
  if (error.validation) return 400;
  const status = error.statusCode;
  return status !== undefined && status >= 400 && status < 500 ? status : 500;
}

/**
 * The detail each Fastify client error gets: copies of Fastify's own fixed
 * messages. Chosen by code, never read from the error, because any code can
 * throw an error with a borrowed `code` and its own message.
 */
const clientErrorDetails = new Map([
  ['FST_ERR_CTP_INVALID_JSON_BODY', "Body is not valid JSON but content-type is set to 'application/json'"],
  ['FST_ERR_CTP_EMPTY_JSON_BODY', "Body cannot be empty when content-type is set to 'application/json'"],
  ['FST_ERR_CTP_BODY_TOO_LARGE', 'Request body is too large'],
  ['FST_ERR_CTP_INVALID_MEDIA_TYPE', 'Unsupported Media Type'],
  ['FST_ERR_CTP_INVALID_CONTENT_LENGTH', 'Request body size did not match Content-Length'],
  // contact/routes.ts, from @fastify/rate-limit.
  ['CONTACT_RATE_LIMITED', 'Too many messages from this address. Please try again later.'],
  // auth/routes.ts, from @fastify/rate-limit.
  ['SIGN_IN_RATE_LIMITED', 'Too many sign-in emails. Try again later.'],
]);
const genericClientDetail = 'The request could not be processed.';

export function registerProblemHandlers(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => {
    logRejected(request, 404);
    return sendProblem(reply, 404, `No route for ${request.method} ${pathOf(request.url)}.`);
  });

  // onError watches: Fastify runs it before setErrorHandler, when the reply
  // isn't built yet (reply.statusCode is still 200), and it can't change the
  // response. It only logs, with the status setErrorHandler is about to send.
  app.addHook('onError', (request, _reply, error, done) => {
    const status = statusFor(error);
    const path = pathOf(request.url);
    if (status >= 500) {
      // A bug: keep the whole error, stack included.
      request.log.error({ err: error, status, path }, 'request failed');
    } else {
      const invalidFields = error.validation ? toFieldErrors(error.validation).length : undefined;
      logRejected(request, status, { code: error.code, invalidFields });
    }
    done();
  });

  // setErrorHandler decides: it picks the status and builds the body.
  app.setErrorHandler((error: FastifyError, _request, reply) => {
    const status = statusFor(error);
    if (error.validation) {
      const where = error.validationContext ?? 'request';
      const fieldErrors = toFieldErrors(error.validation);
      // The client picks how many unknown fields it sends, so the list is
      // capped: a 119 KB body could otherwise produce a 539 KB response.
      if (fieldErrors.length <= maxFieldErrors) {
        return sendProblem(reply, status, `The ${where} is invalid.`, fieldErrors);
      }
      const detail = `The ${where} has ${fieldErrors.length} invalid fields; the first ${maxFieldErrors} are listed.`;
      return sendProblem(reply, status, detail, fieldErrors.slice(0, maxFieldErrors));
    }
    // Never the error's own message: a statusCode or code proves nothing.
    if (status < 500) {
      const detail = clientErrorDetails.get(error.code) ?? genericClientDetail;
      return sendProblem(reply, status, detail);
    }
    // Generic detail only; the real error is in the log.
    return sendProblem(reply, status, 'The server failed to handle the request.');
  });
}
