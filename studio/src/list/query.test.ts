import { describe, expect, it } from 'vitest';
import { listHref, readListQuery, sortLink, type ListQuery } from './query.ts';

const defaults: ListQuery = { sort: 'date', order: 'desc' };

function ok(query: ListQuery) {
  return { kind: 'ok', query };
}

describe('readListQuery', () => {
  it('gives the defaults with no parameters', () => {
    expect(readListQuery({})).toEqual(ok(defaults));
  });

  it.each(['draft', 'published'] as const)('accepts status=%s', (status) => {
    expect(readListQuery({ status })).toEqual(ok({ ...defaults, status }));
  });

  it.each(['date', 'title'] as const)('accepts sort=%s', (sort) => {
    expect(readListQuery({ sort })).toEqual(ok({ ...defaults, sort }));
  });

  it.each(['desc', 'asc'] as const)('accepts order=%s', (order) => {
    expect(readListQuery({ order })).toEqual(ok({ ...defaults, order }));
  });

  it.each(['go', 'machine-learning', 'a1', 'x'.repeat(100)])('accepts tag=%s', (tag) => {
    expect(readListQuery({ tag })).toEqual(ok({ ...defaults, tag }));
  });

  it('keeps a cursor as it is, whatever its characters', () => {
    expect(readListQuery({ cursor: 'a+b/c=' })).toEqual(ok({ ...defaults, cursor: 'a+b/c=' }));
    expect(readListQuery({ cursor: 'x'.repeat(400) })).toEqual(ok({ ...defaults, cursor: 'x'.repeat(400) }));
  });

  it('reads every parameter together', () => {
    expect(readListQuery({ status: 'draft', tag: 'go', sort: 'title', order: 'asc', cursor: 'c1' })).toEqual(
      ok({ status: 'draft', tag: 'go', sort: 'title', order: 'asc', cursor: 'c1' }),
    );
  });

  it('ignores parameters it doesn’t know', () => {
    expect(readListQuery({ utm_source: 'x', limit: '5', status: 'draft' })).toEqual(ok({ ...defaults, status: 'draft' }));
  });

  it('reads a search, trimmed', () => {
    expect(readListQuery({ q: '  sea walk ' })).toEqual(ok({ ...defaults, q: 'sea walk' }));
  });

  it.each(['  ', '\t', ' \n '])('treats a blank search %j as not given', (q) => {
    expect(readListQuery({ q })).toEqual(ok(defaults));
  });

  it('accepts 100 letters, and 51 emoji (102 UTF-16 units but 51 characters)', () => {
    expect(readListQuery({ q: 'a'.repeat(100) })).toEqual(ok({ ...defaults, q: 'a'.repeat(100) }));
    expect(readListQuery({ q: '😀'.repeat(51) })).toEqual(ok({ ...defaults, q: '😀'.repeat(51) }));
  });

  it('accepts a cursor of 2,048 characters', () => {
    expect(readListQuery({ cursor: 'x'.repeat(2048) })).toEqual(ok({ ...defaults, cursor: 'x'.repeat(2048) }));
  });

  it('counts a single empty value as not given', () => {
    expect(readListQuery({ status: '', tag: '', sort: '', order: '', cursor: '' })).toEqual(ok(defaults));
  });

  it.each([
    ['a repeated parameter', { sort: ['date', 'title'] }],
    ['a repeated parameter with an empty value', { status: ['', 'draft'] }],
    ['a repeated cursor', { cursor: ['a', 'b'] }],
    ['an unknown status', { status: 'archived' }],
    ['an unknown sort', { sort: 'status' }],
    ['the retired sort createdAt', { sort: 'createdAt' }],
    ['the retired sort updatedAt', { sort: 'updatedAt' }],
    ['the retired sort publishedAt', { sort: 'publishedAt' }],
    ['an unknown order', { order: 'up' }],
    ['a capital letter in a tag', { tag: 'Go' }],
    ['a tag starting with a hyphen', { tag: '-go' }],
    ['a tag ending with a hyphen', { tag: 'go-' }],
    ['a double hyphen in a tag', { tag: 'a--b' }],
    ['a space in a tag', { tag: 'a b' }],
    ['a 101-character tag', { tag: 'x'.repeat(101) }],
    ['a 2,049-character cursor', { cursor: 'x'.repeat(2049) }],
    ['a repeated search', { q: ['a', 'b'] }],
    ['a 101-character search', { q: 'a'.repeat(101) }],
    ['a 101-emoji search', { q: '😀'.repeat(101) }],
    ['a NUL in the search', { q: 'a\u0000b' }],
  ])('rejects %s', (_name, params) => {
    expect(readListQuery(params)).toEqual({ kind: 'invalid' });
  });
});

describe('listHref', () => {
  it('is / for the defaults', () => {
    expect(listHref(defaults)).toBe('/');
  });

  it('leaves out the default sort and order', () => {
    expect(listHref({ ...defaults, status: 'draft' })).toBe('/?status=draft');
  });

  it('writes the other values in a fixed order', () => {
    expect(listHref({ cursor: 'c1', order: 'asc', sort: 'title', tag: 'go', status: 'published' })).toBe(
      '/?status=published&tag=go&sort=title&order=asc&cursor=c1',
    );
  });

  it('writes the search after the tag, encoded', () => {
    expect(listHref({ ...defaults, status: 'draft', tag: 'go', q: 'sea walk & co' })).toBe('/?status=draft&tag=go&q=sea%20walk%20%26%20co');
  });

  it('encodes a cursor with reserved characters', () => {
    expect(listHref({ ...defaults, cursor: 'a+b/c=' })).toBe('/?cursor=a%2Bb%2Fc%3D');
  });
});

describe('sortLink', () => {
  it('reverses the order of the column the list is sorted by', () => {
    expect(sortLink(defaults, 'date')).toBe('/?order=asc');
    expect(sortLink({ ...defaults, order: 'asc' }, 'date')).toBe('/');
    expect(sortLink({ sort: 'title', order: 'asc' }, 'title')).toBe('/?sort=title');
  });

  it('starts another column A to Z for the title and newest first for a date', () => {
    expect(sortLink(defaults, 'title')).toBe('/?sort=title&order=asc');
    expect(sortLink({ sort: 'title', order: 'asc' }, 'date')).toBe('/');
    expect(sortLink({ sort: 'title', order: 'desc' }, 'date')).toBe('/');
  });

  it('keeps the status, tag and search, and drops the cursor', () => {
    expect(sortLink({ ...defaults, status: 'draft', tag: 'go', q: 'sea', cursor: 'c1' }, 'title')).toBe(
      '/?status=draft&tag=go&q=sea&sort=title&order=asc',
    );
  });
});
