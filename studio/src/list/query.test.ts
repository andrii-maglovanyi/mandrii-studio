import { describe, expect, it } from 'vitest';
import { listHref, readListQuery, type ListQuery } from './query.ts';

const defaults: ListQuery = { sort: 'updatedAt', order: 'desc' };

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

  it.each(['updatedAt', 'createdAt', 'publishedAt', 'title'] as const)('accepts sort=%s', (sort) => {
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
    expect(readListQuery({ status: 'draft', tag: 'go', sort: 'createdAt', order: 'asc', cursor: 'c1' })).toEqual(
      ok({ status: 'draft', tag: 'go', sort: 'createdAt', order: 'asc', cursor: 'c1' }),
    );
  });

  it('ignores parameters it doesn’t know', () => {
    expect(readListQuery({ utm_source: 'x', limit: '5', status: 'draft' })).toEqual(ok({ ...defaults, status: 'draft' }));
  });

  it('counts a single empty value as not given', () => {
    expect(readListQuery({ status: '', tag: '', sort: '', order: '', cursor: '' })).toEqual(ok(defaults));
  });

  it.each([
    ['a repeated parameter', { sort: ['createdAt', 'updatedAt'] }],
    ['a repeated parameter with an empty value', { status: ['', 'draft'] }],
    ['a repeated cursor', { cursor: ['a', 'b'] }],
    ['an unknown status', { status: 'archived' }],
    ['an unknown sort', { sort: 'status' }],
    ['an unknown order', { order: 'up' }],
    ['a capital letter in a tag', { tag: 'Go' }],
    ['a tag starting with a hyphen', { tag: '-go' }],
    ['a tag ending with a hyphen', { tag: 'go-' }],
    ['a double hyphen in a tag', { tag: 'a--b' }],
    ['a space in a tag', { tag: 'a b' }],
    ['a 101-character tag', { tag: 'x'.repeat(101) }],
    ['a 401-character cursor', { cursor: 'x'.repeat(401) }],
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
    expect(listHref({ cursor: 'c1', order: 'asc', sort: 'createdAt', tag: 'go', status: 'published' })).toBe(
      '/?status=published&tag=go&sort=createdAt&order=asc&cursor=c1',
    );
  });

  it('encodes a cursor with reserved characters', () => {
    expect(listHref({ ...defaults, cursor: 'a+b/c=' })).toBe('/?cursor=a%2Bb%2Fc%3D');
  });
});
