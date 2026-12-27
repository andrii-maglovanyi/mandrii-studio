/**
 * Page cursors for the public post lists (design.md §4). A cursor is base64url
 * of `{ s, t, i }`: the list it belongs to, and the publication time and id of
 * the last item on the page. Clients treat it as opaque. Nothing is signed: it
 * only ever points at public data, but every field is checked before it can
 * reach SQL, where a bad date or uuid would become a 500.
 */

/** Where a page ends in a public list. `publishedAt` keeps Postgres's microseconds. */
export interface Position {
  publishedAt: string;
  id: string;
}

/** Longer input can't be a cursor: a 100-character tag slug gives about 270. */
const maxLength = 400;
const base64url = /^[A-Za-z0-9_-]+$/;
// Years 0001 to 9999: Postgres rejects year 0000, which JavaScript's Date accepts.
const timestamp = /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeCursor(scope: string, position: Position): string {
  return Buffer.from(JSON.stringify({ s: scope, t: position.publishedAt, i: position.id })).toString('base64url');
}

/** A real date and time: read back through Date, its first 23 characters come out the same. */
function isRealTime(value: string): boolean {
  const millis = `${value.slice(0, 23)}Z`;
  const date = new Date(millis);
  return !Number.isNaN(date.getTime()) && date.toISOString() === millis;
}

/** The position in `cursor`, or undefined when it isn't a cursor of the list named by `scope`. */
export function decodeCursor(cursor: string, scope: string): Position | undefined {
  if (cursor.length > maxLength || !base64url.test(cursor)) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    return undefined;
  }
  // An array has no `s`, so the scope check below rejects it.
  if (typeof value !== 'object' || value === null) return undefined;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).length !== 3) return undefined;
  const { s, t, i } = fields;
  if (s !== scope || typeof t !== 'string' || typeof i !== 'string') return undefined;
  if (!timestamp.test(t) || !isRealTime(t) || !uuid.test(i)) return undefined;
  return { publishedAt: t, id: i };
}
