/**
 * Page cursors for the post lists. A cursor is base64url of `{ s, t, i }`: the
 * list it belongs to, and the sort value (a time, or null where the list allows
 * one) and id of the last item on the page. Clients treat it as opaque.
 * Nothing is signed: a public cursor only points at public data, and a studio
 * cursor only at posts the owner can already list in full (behind the login
 * once it exists). Every field is checked before it can reach SQL, where a bad
 * date or uuid would become a 500.
 */

import type { DatedPosition, Position } from './store.js';

/**
 * Longer input can't be a public cursor. Studio cursors pass their own, larger
 * limit: a title sort carries the title (schemas.ts, studioCursorMaxLength).
 */
const defaultMaxLength = 400;
const base64url = /^[A-Za-z0-9_-]+$/;
// Years 0001 to 9999: Postgres rejects year 0000, which JavaScript's Date accepts.
const timestamp = /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeCursor(scope: string, position: Position): string {
  return Buffer.from(JSON.stringify({ s: scope, t: position.value, i: position.id })).toString('base64url');
}

/** A real date and time: read back through Date, its first 23 characters come out the same. */
function isRealTime(value: string): boolean {
  const millis = `${value.slice(0, 23)}Z`;
  const date = new Date(millis);
  return !Number.isNaN(date.getTime()) && date.toISOString() === millis;
}

export interface DecodeOptions {
  /** The list sorts by a time some posts don't have, so `t` may be null. */
  nullable?: boolean;
  /** The list sorts by title: `t` is a title (1 to 200 characters, no NUL) or null for an untitled post. */
  value?: 'time' | 'title';
  /** The longest cursor this list issues. Default 400. */
  maxLength?: number;
}

/** A post title as the API stores it: 1 to 200 characters (code points), no NUL. */
function isTitle(value: string): boolean {
  const length = [...value].length;
  return length >= 1 && length <= 200 && !value.includes('\u0000');
}

/** The position in `cursor`, or undefined when it isn't a cursor of the list named by `scope`. */
export function decodeCursor(cursor: string, scope: string, options?: { nullable?: false }): DatedPosition | undefined;
export function decodeCursor(cursor: string, scope: string, options: DecodeOptions): Position | undefined;
export function decodeCursor(cursor: string, scope: string, options: DecodeOptions = {}): Position | undefined {
  if (cursor.length > (options.maxLength ?? defaultMaxLength) || !base64url.test(cursor)) return undefined;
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
  if (s !== scope || typeof i !== 'string' || !uuid.test(i)) return undefined;
  if (options.value === 'title') {
    if (t === null) return { value: null, id: i };
    return typeof t === 'string' && isTitle(t) ? { value: t, id: i } : undefined;
  }
  if (t === null && options.nullable === true) return { value: null, id: i };
  if (typeof t !== 'string' || !timestamp.test(t) || !isRealTime(t)) return undefined;
  return { value: t, id: i };
}
