import { describe, expect, it } from 'vitest';
import { parseCreateInput, parseSaveInput } from './action-input.ts';

const id = '00000000-0000-4000-8000-000000000001';

describe('parseSaveInput', () => {
  it('keeps a valid save as it is', () => {
    const input = { id, changes: { title: null, slug: 'plans', body: 'Ideas' }, tags: ['Go', 'Rust'] };
    expect(parseSaveInput(input)).toEqual(input);
  });

  it('keeps a save without tags', () => {
    expect(parseSaveInput({ id, changes: { body: '' } })).toEqual({ id, changes: { body: '' } });
  });

  // add-owner-login design.md §11: the first save after a post kept in place opens it itself.
  it('keeps a handoff save', () => {
    expect(parseSaveInput({ id, changes: { body: '' }, handoff: true })).toEqual({ id, changes: { body: '' }, handoff: true });
  });

  it.each([
    ['not an object', 'save'],
    ['no id', { changes: {} }],
    ['a number id', { id: 1, changes: {} }],
    ['a number title', { id, changes: { title: 42 } }],
    ['an object body', { id, changes: { body: { text: 'x' } } }],
    ['a null slug', { id, changes: { slug: null } }],
    ['an unknown change', { id, changes: { status: 'published' } }],
    ['an unknown key', { id, changes: {}, publish: true }],
    ['a body of 300 000 characters', { id, changes: { body: 'a'.repeat(300_000) } }],
    ['a title of 1 001 characters', { id, changes: { title: 'a'.repeat(1001) } }],
    ['21 tags', { id, changes: {}, tags: Array.from({ length: 21 }, (_, i) => `t${String(i)}`) }],
    ['a number tag', { id, changes: {}, tags: [42] }],
    ['a tag of 201 characters', { id, changes: {}, tags: ['a'.repeat(201)] }],
    ['tags that are not a list', { id, changes: {}, tags: 'go' }],
    ['a handoff that isn’t true', { id, changes: {}, handoff: 'yes' }],
    ['a handoff of false', { id, changes: {}, handoff: false }],
  ])('refuses %s', (_name, value) => {
    expect(parseSaveInput(value)).toBeNull();
  });
});

describe('parseCreateInput', () => {
  it('keeps a valid create, with or without a slug', () => {
    expect(parseCreateInput({ title: 'Sea', body: 'Cold.', tags: ['Go'] })).toEqual({ title: 'Sea', body: 'Cold.', tags: ['Go'] });
    expect(parseCreateInput({ title: null, body: '', slug: 'sea', tags: [] })).toEqual({ title: null, body: '', slug: 'sea', tags: [] });
  });

  it.each([
    ['no body', { title: null, tags: [] }],
    ['no tags', { title: null, body: '' }],
    ['a missing title', { body: '', tags: [] }],
    ['an unknown key', { title: null, body: '', tags: [], id }],
    ['a body of 300 000 characters', { title: null, body: 'a'.repeat(300_000), tags: [] }],
    ['a slug of 201 characters', { title: null, body: '', slug: 'a'.repeat(201), tags: [] }],
    ['21 tags', { title: null, body: '', tags: Array.from({ length: 21 }, () => 'x') }],
  ])('refuses %s', (_name, value) => {
    expect(parseCreateInput(value)).toBeNull();
  });
});
