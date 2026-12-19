import { STATUS_CODES } from 'node:http';
import type {
  FastifyError,
  FastifyInstance,
  FastifyReply,
  FastifySchemaValidationError,
  FastifyServerOptions,
} from 'fastify';

export interface FieldError {
  /** Field name, or "" when the whole body is invalid. */
  field: string;
  message: string;
}

/** RFC 9457 problem details. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail: string;
  /** Path of the request that failed, without its query string. */
  instance: string;
  errors?: FieldError[];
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
    // Query strings can hold tokens; the path is enough to name the request.
    instance: reply.request.url.split('?', 1)[0] ?? '',
    ...(errors ? { errors } : {}),
  };
  return reply.code(status).type('application/problem+json').send(problem);
}

// Ajv reports a failed `pattern` with the regex itself; say what it means instead.
const patternMessages: Record<string, string> = {
  title: 'must not be only whitespace',
  slug: 'must be lowercase letters a-z, digits and single hyphens, not starting or ending with a hyphen',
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
  if (error.keyword === 'pattern' && patternMessages[field]) return patternMessages[field];
  return error.message ?? 'is invalid';
}

/** One entry per invalid field: the first Ajv error for that field wins. */
export function toFieldErrors(validation: FastifySchemaValidationError[]): FieldError[] {
  const byField = new Map<string, FieldError>();
  for (const error of validation) {
    const field = fieldOf(error);
    if (!byField.has(field)) byField.set(field, { field, message: messageOf(error, field) });
  }
  return [...byField.values()];
}

/**
 * For errors Fastify raises in the router, before the error handler runs
 * (a malformed URL escape). Passed as Fastify's `frameworkErrors` option.
 */
export const frameworkErrorHandler: NonNullable<FastifyServerOptions['frameworkErrors']> = (
  error,
  _request,
  reply,
) => {
  const status = error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500
    ? error.statusCode
    : 400;
  void sendProblem(reply, status, error.message);
};

export function registerProblemHandlers(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) =>
    sendProblem(reply, 404, `No route for ${request.method} ${request.url}.`),
  );

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.validation) {
      const where = error.validationContext ?? 'request';
      return sendProblem(reply, 400, `The ${where} is invalid.`, toFieldErrors(error.validation));
    }

    // Fastify's own client errors (malformed JSON, wrong content type, body too
    // large) keep their status; their messages hold no internal detail.
    const status = error.statusCode;
    if (status !== undefined && status >= 400 && status < 500) {
      return sendProblem(reply, status, error.message);
    }

    request.log.error(error);
    return sendProblem(reply, 500, 'The server failed to handle the request.');
  });
}
