import { describe, expect, it } from 'vitest';
import { addTag, bodyProblem, slugProblem, titleProblem, titleValue } from './rules.ts';

const nul = '\u0000';
const nulMessage = 'Remove the NUL character (U+0000).';

describe('titleValue', () => {
  it('makes an empty field null and keeps anything else as typed', () => {
    expect(titleValue('')).toBeNull();
    expect(titleValue('Plans')).toBe('Plans');
    expect(titleValue(' Plans ')).toBe(' Plans ');
  });
});

describe('titleProblem', () => {
  it('accepts an empty title (no title) and 200 characters', () => {
    expect(titleProblem('')).toBeNull();
    expect(titleProblem('a'.repeat(200))).toBeNull();
  });

  it('rejects 201 characters, counting an emoji as one', () => {
    expect(titleProblem('a'.repeat(201))).toBe('Use at most 200 characters.');
    expect(titleProblem('😀'.repeat(200))).toBeNull();
    expect(titleProblem('😀'.repeat(201))).toBe('Use at most 200 characters.');
  });

  it.each(['   ', '\t\n'])('rejects a title of only whitespace (%j)', (title) => {
    expect(titleProblem(title)).toBe('Add a visible character, or leave the title empty.');
  });

  it('rejects NUL', () => {
    expect(titleProblem(`Pla${nul}ns`)).toBe(nulMessage);
  });
});

describe('bodyProblem', () => {
  it('accepts an empty body and 100 000 characters, and rejects 100 001', () => {
    expect(bodyProblem('')).toBeNull();
    expect(bodyProblem('a'.repeat(100_000))).toBeNull();
    expect(bodyProblem('a'.repeat(100_001))).toBe('Use at most 100 000 characters.');
  });

  it('counts an emoji as one character, as the API does', () => {
    expect(bodyProblem('😀'.repeat(100_000))).toBeNull();
  });

  it('rejects NUL', () => {
    expect(bodyProblem(`Cold${nul}`)).toBe(nulMessage);
  });
});

describe('slugProblem', () => {
  it('accepts 100 characters and rejects 101', () => {
    expect(slugProblem('a'.repeat(100))).toBeNull();
    expect(slugProblem('a'.repeat(101))).toBe('Use at most 100 characters.');
  });

  it.each(['Hello World', '-a', 'a-', 'a--b', 'héllo', ''])('rejects %j', (slug) => {
    expect(slugProblem(slug)).toBe('Use lowercase letters a-z, digits and single hyphens.');
  });

  it.each(['hello', 'sea-walk-2', '30-december-2026'])('accepts %j', (slug) => {
    expect(slugProblem(slug)).toBeNull();
  });
});

describe('addTag', () => {
  it('normalises the name and gives its slug', () => {
    expect(addTag([], '  Machine   Learning ')).toEqual({ ok: true, name: 'Machine Learning', slug: 'machine-learning' });
  });

  it('calls a name with the slug of a listed tag a duplicate', () => {
    expect(addTag(['Go'], 'go')).toEqual({ ok: false, reason: 'duplicate' });
    expect(addTag(['Café au lait'], 'cafe AU lait')).toEqual({ ok: false, reason: 'duplicate' });
  });

  it('allows a fifth tag and refuses a sixth', () => {
    expect(addTag(['a', 'b', 'c', 'd'], 'e')).toMatchObject({ ok: true });
    expect(addTag(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual({ ok: false, message: 'A post can have at most 5 tags.', full: true });
  });

  it('refuses a name with no ASCII letter or digit', () => {
    expect(addTag([], 'Київ')).toEqual({ ok: false, message: 'Use at least one letter a-z or digit.' });
  });

  it('accepts 50 characters after trimming and refuses 51, counting an emoji as one', () => {
    expect(addTag([], `  ${'a'.repeat(50)}  `)).toMatchObject({ ok: true });
    expect(addTag([], `${'a'.repeat(49)}😀`)).toMatchObject({ ok: true });
    expect(addTag([], 'a'.repeat(51))).toEqual({ ok: false, message: 'Use at most 50 characters.' });
  });

  it('refuses NUL', () => {
    expect(addTag([], `go${nul}`)).toEqual({ ok: false, message: nulMessage });
  });

  it('refuses an empty name quietly', () => {
    expect(addTag([], '   ')).toEqual({ ok: false, reason: 'empty' });
  });
});
