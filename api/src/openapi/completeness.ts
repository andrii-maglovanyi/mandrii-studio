import { ownerNote } from './operations.js';

// What every operation in the contract must carry (design.md §8, item 3).
// A pure function over the document, so each rule is tested with a small
// hand-written document and the real one is asserted to have no problems.

interface Response {
  description?: string;
  content?: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

interface Operation {
  operationId?: unknown;
  tags?: unknown;
  summary?: unknown;
  description?: unknown;
  security?: unknown;
  responses?: Record<string, Response | undefined>;
}

type Paths = Record<string, Record<string, Operation | undefined> | undefined>;

/** The generator's text for a response that declares no description. */
const generatorDefaultDescription = 'Default Response';

const allowedTags = ['public', 'studio', 'auth', 'contact', 'health'];

/** Owner routes outside the `studio` tag: signing out needs the session it ends. */
const ownerRoutesOutsideStudio = ['DELETE /auth/session'];

function isOwnerSession(security: unknown): boolean {
  return (
    Array.isArray(security) &&
    security.length === 1 &&
    JSON.stringify(security[0]) === JSON.stringify({ ownerSession: [] })
  );
}

/** Owner routes declare the bearer scheme and document its 401 (add-owner-login). */
function securityProblems(route: string, operation: Operation): string[] {
  const tag = Array.isArray(operation.tags) ? (operation.tags[0] as unknown) : undefined;
  const owner = tag === 'studio' || ownerRoutesOutsideStudio.includes(route);
  if (!owner) return operation.security === undefined ? [] : ['declares security but is not an owner route'];
  const problems: string[] = [];
  if (!isOwnerSession(operation.security)) problems.push('owner route without the ownerSession security');
  const unauthorized = operation.responses?.['401'];
  if (unauthorized?.content?.['application/problem+json'] === undefined || unauthorized.headers?.['WWW-Authenticate'] === undefined) {
    problems.push('owner route without a 401 problem+json with WWW-Authenticate');
  }
  return problems;
}

function responseProblems(responses: Record<string, Response | undefined>): string[] {
  const problems: string[] = [];
  if (!Object.keys(responses).some((status) => /^2\d\d$/.test(status))) {
    problems.push('no 2xx response');
  }
  if (responses.default?.content?.['application/problem+json'] === undefined) {
    problems.push('no default problem+json response');
  }
  for (const [status, response] of Object.entries(responses)) {
    if (response?.description === generatorDefaultDescription) {
      problems.push(`response ${status} has no description`);
    }
  }
  return problems;
}

function namingProblems(operation: Operation): string[] {
  const problems: string[] = [];
  if (typeof operation.operationId !== 'string' || operation.operationId === '') problems.push('no operationId');
  const tags = operation.tags;
  const tag = Array.isArray(tags) && tags.length === 1 ? (tags[0] as unknown) : undefined;
  if (typeof tag !== 'string' || !allowedTags.includes(tag)) {
    problems.push(`needs exactly one tag of ${allowedTags.join(', ')}`);
  }
  if (typeof operation.summary !== 'string' || operation.summary === '') problems.push('no summary');
  if (tag === 'studio' && !(typeof operation.description === 'string' && operation.description.includes(ownerNote))) {
    problems.push('studio operation without the owner note');
  }
  return problems;
}

/** Each problem names its route as `METHOD /path`. */
export function contractProblems(document: { paths?: unknown; components?: unknown }): string[] {
  const operations = Object.entries((document.paths ?? {}) as Paths).flatMap(([path, item]) =>
    Object.entries(item ?? {}).map(([method, operation]) => ({ route: `${method.toUpperCase()} ${path}`, operation: operation ?? {} })),
  );
  const problems = operations.flatMap(({ route, operation }) =>
    [...namingProblems(operation), ...securityProblems(route, operation), ...responseProblems(operation.responses ?? {})].map(
      (problem) => `${route}: ${problem}`,
    ),
  );

  const routesById = new Map<string, string[]>();
  for (const { route, operation } of operations) {
    if (typeof operation.operationId === 'string') {
      routesById.set(operation.operationId, [...(routesById.get(operation.operationId) ?? []), route]);
    }
  }
  for (const [id, routes] of routesById) {
    if (routes.length > 1) problems.push(`operationId ${id} is used by ${routes.join(' and ')}`);
  }

  const scheme = (document.components as { securitySchemes?: Record<string, { type?: unknown; scheme?: unknown }> } | undefined)
    ?.securitySchemes?.ownerSession;
  if (scheme?.type !== 'http' || scheme.scheme !== 'bearer') problems.push('the document has no ownerSession bearer scheme');
  return problems;
}
