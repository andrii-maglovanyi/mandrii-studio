import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from './cursor.js';

const id = '01940000-abcd-7def-8000-00000000000f';
const position = { value: '2026-01-05T10:00:00.123456Z', id };

/** A cursor as the API would build it, from any JSON value, to test what decoding accepts. */
function raw(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('cursor', () => {
  it('a position with microseconds comes back unchanged', () => {
    const cursor = encodeCursor('posts', position);

    expect(decodeCursor(cursor, 'posts')).toEqual(position);
  });

  it('is base64url of the scope, time and id, with no padding', () => {
    const cursor = encodeCursor('posts', position);

    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))).toEqual({
      s: 'posts',
      t: '2026-01-05T10:00:00.123456Z',
      i: id,
    });
  });

  it('accepts a leap day and a tag scope with a 100-character slug', () => {
    const scope = `tag:${'a'.repeat(100)}`;
    const leapDay = { value: '2028-02-29T23:59:59.999999Z', id };

    const cursor = encodeCursor(scope, leapDay);

    expect(cursor.length).toBeLessThanOrEqual(400);
    expect(decodeCursor(cursor, scope)).toEqual(leapDay);
  });

  it('accepts the first and last years Postgres and the pattern allow', () => {
    for (const value of ['0001-01-01T00:00:00.000000Z', '9999-12-31T23:59:59.999999Z']) {
      expect(decodeCursor(raw({ s: 'posts', t: value, i: id }), 'posts')).toEqual({ value, id });
    }
  });

  it('a null value comes back unchanged when the list allows one', () => {
    const scope = 'studio:::publishedAt:desc';
    const undated = { value: null, id };

    expect(decodeCursor(encodeCursor(scope, undated), scope, { nullable: true })).toEqual(undated);
  });

  it('a title, or null for an untitled post, comes back unchanged in title mode', () => {
    const scope = 'studio:::title:asc';
    for (const value of ['Ґанок і гора: «нотатки»', 'x'.repeat(200), null]) {
      expect(decodeCursor(encodeCursor(scope, { value, id }), scope, { value: 'title' })).toEqual({ value, id });
    }
  });

  it.each([
    ['a number', 42],
    ['an empty title', ''],
    ['201 characters', 'x'.repeat(201)],
    ['a NUL character', 'a\u0000b'],
  ])('rejects %s in title mode', (_name, t) => {
    const scope = 'studio:::title:asc';

    expect(decodeCursor(raw({ s: scope, t, i: id }), scope, { value: 'title' })).toBeUndefined();
  });

  it('accepts a title that looks like a time in title mode', () => {
    const scope = 'studio:::title:asc';
    const t = '2026-01-05T10:00:00.123456Z';

    expect(decodeCursor(raw({ s: scope, t, i: id }), scope, { value: 'title' })).toEqual({ value: t, id });
  });

  it('rejects a title in time mode', () => {
    expect(decodeCursor(raw({ s: 'studio:::updatedAt:desc', t: 'Абетка', i: id }), 'studio:::updatedAt:desc')).toBeUndefined();
  });

  it('rejects a null value when the list sorts by a time every post has', () => {
    const cursor = raw({ s: 'posts', t: null, i: id });

    expect(decodeCursor(cursor, 'posts')).toBeUndefined();
    expect(decodeCursor(cursor, 'posts', { nullable: false })).toBeUndefined();
  });

  it('keeps the longest studio cursor within 400 characters', () => {
    // A 100-character tag and a search, whose SHA-256 in base64url is 43 characters.
    const scope = `studio:published:${'a'.repeat(100)}:publishedAt:desc:${'h'.repeat(43)}`;
    const cursor = encodeCursor(scope, position);

    expect(cursor.length).toBeLessThanOrEqual(400);
    expect(decodeCursor(cursor, scope, { nullable: true })).toEqual(position);
  });

  it('rejects a well-formed cursor over 400 characters', () => {
    const scope = `tag:${'a'.repeat(300)}`;
    const cursor = encodeCursor(scope, position);

    expect(cursor.length).toBeGreaterThan(400);
    expect(decodeCursor(cursor, scope)).toBeUndefined();
  });

  /** A well-formed cursor of exactly `length` characters (a multiple of 4): its JSON is padded through the scope. */
  function cursorOfLength(length: number): { cursor: string; scope: string } {
    const bytes = (length / 4) * 3;
    const fixed = JSON.stringify({ s: '', t: 'x', i: id }).length;
    const scope = 's'.repeat(bytes - fixed);
    return { cursor: raw({ s: scope, t: 'x', i: id }), scope };
  }

  it('accepts a 2,048-character cursor with the studio limit, and rejects 2,049', () => {
    const exact = cursorOfLength(2048);
    // One more base64url character decodes to the same JSON, so only the length can reject it.
    const over = `${exact.cursor}A`;
    expect([exact.cursor.length, over.length]).toEqual([2048, 2049]);
    expect(decodeCursor(over, exact.scope, { value: 'title', maxLength: 4096 })).toEqual({ value: 'x', id });

    expect(decodeCursor(exact.cursor, exact.scope, { value: 'title', maxLength: 2048 })).toEqual({ value: 'x', id });
    expect(decodeCursor(over, exact.scope, { value: 'title', maxLength: 2048 })).toBeUndefined();
    expect(decodeCursor(exact.cursor, exact.scope, { value: 'title' })).toBeUndefined();
  });

  it('accepts a 400-character cursor by default, and rejects 401', () => {
    const exact = cursorOfLength(400);
    const over = `${exact.cursor}A`;
    expect([exact.cursor.length, over.length]).toEqual([400, 401]);
    expect(decodeCursor(over, exact.scope, { value: 'title', maxLength: 4096 })).toEqual({ value: 'x', id });

    expect(decodeCursor(exact.cursor, exact.scope, { value: 'title' })).toEqual({ value: 'x', id });
    expect(decodeCursor(over, exact.scope, { value: 'title' })).toBeUndefined();
  });

  it('rejects a cursor from another list', () => {
    expect(decodeCursor(encodeCursor('posts', position), 'tag:go')).toBeUndefined();
    expect(decodeCursor(encodeCursor('tag:go', position), 'posts')).toBeUndefined();
    expect(decodeCursor(encodeCursor('tag:go', position), 'tag:rust')).toBeUndefined();
  });

  it.each([
    ['plain text', 'abc'],
    ['an empty string', ''],
    ['base64url of something other than JSON', Buffer.from('not json').toString('base64url')],
    ['a JSON array', raw(['posts', position.value, id])],
    ['JSON null', raw(null)],
    ['a missing key', raw({ s: 'posts', t: position.value })],
    ['an extra key', raw({ s: 'posts', t: position.value, i: id, x: 1 })],
    ['a time that is not a string', raw({ s: 'posts', t: 1_767_607_200_000, i: id })],
    ['an uppercase uuid', raw({ s: 'posts', t: position.value, i: id.toUpperCase() })],
    ['a malformed uuid', raw({ s: 'posts', t: position.value, i: 'not-a-uuid' })],
    ['milliseconds only', raw({ s: 'posts', t: '2026-01-05T10:00:00.123Z', i: id })],
    ['no time zone', raw({ s: 'posts', t: '2026-01-05T10:00:00.123456', i: id })],
    ['year 0000', raw({ s: 'posts', t: '0000-01-01T00:00:00.123456Z', i: id })],
    ['30 February', raw({ s: 'posts', t: '2026-02-30T10:00:00.123456Z', i: id })],
    ['29 February in a common year', raw({ s: 'posts', t: '2026-02-29T10:00:00.123456Z', i: id })],
    ['hour 24', raw({ s: 'posts', t: '2026-01-05T24:00:00.000000Z', i: id })],
    ['a base64 padding character', `${encodeCursor('posts', position)}=`],
  ])('rejects %s', (_case, cursor) => {
    expect(decodeCursor(cursor, 'posts')).toBeUndefined();
  });
});
