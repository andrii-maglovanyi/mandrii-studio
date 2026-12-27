// How each route is named and grouped in the contract (design.md §7). Client
// generators name their functions after `operationId`, so renaming one
// breaks generated clients.

type Tag = 'public' | 'studio' | 'contact' | 'health';

/** Said on every studio operation until owner login exists. */
export const ownerNote = 'Intended for owner use; currently unauthenticated.';

/** The documentation part of a route schema; Fastify ignores these keys. */
export function operation(operationId: string, tag: Tag, summary: string) {
  return { operationId, tags: [tag], summary, ...(tag === 'studio' ? { description: ownerNote } : {}) };
}
