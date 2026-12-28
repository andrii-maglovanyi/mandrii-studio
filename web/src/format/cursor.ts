export type CursorParam = { kind: 'first-page' } | { kind: 'cursor'; cursor: string } | { kind: 'invalid' };

/**
 * Reads the home page's `cursor` query parameter. An empty or repeated cursor is
 * invalid: the page shows its 404 without asking the API, which would answer 400.
 */
export function readCursor(value: string | string[] | undefined): CursorParam {
  if (value === undefined) return { kind: 'first-page' };
  if (typeof value !== 'string' || value === '') return { kind: 'invalid' };
  return { kind: 'cursor', cursor: value };
}
