// How each route is named and grouped in the contract (design.md §7). Client
// generators name their functions after `operationId`, so renaming one
// breaks generated clients.

type Tag = 'public' | 'studio' | 'auth' | 'contact' | 'health';

/** Said on every studio operation. */
export const ownerNote = "Intended for owner use; needs the owner's session.";

/** The security requirement of an owner route: the session from POST /auth/sessions as a bearer token. */
export const ownerSecurity = [{ ownerSession: [] }];

/** The documentation part of a route schema; Fastify ignores these keys. */
export function operation(operationId: string, tag: Tag, summary: string) {
  return { operationId, tags: [tag], summary, ...(tag === 'studio' ? { description: ownerNote, security: ownerSecurity } : {}) };
}
