/** The API's `cursor` maxLength (api/openapi.yaml). */
const maxCursorLength = 400;

export type CursorParam = { kind: 'first-page' } | { kind: 'cursor'; cursor: string } | { kind: 'invalid' };

/**
 * Reads the home page's `cursor` query parameter. An empty, repeated or over-long
 * cursor is invalid: the page shows its 404 without asking the API, which would answer
 * 400 (or fail on a very long URL).
 */
export function readCursor(value: string | string[] | undefined): CursorParam {
  if (value === undefined) return { kind: 'first-page' };
  if (typeof value !== 'string' || value === '' || value.length > maxCursorLength) return { kind: 'invalid' };
  return { kind: 'cursor', cursor: value };
}
