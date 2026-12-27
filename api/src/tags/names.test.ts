import { describe, expect, it } from 'vitest';
import { normalizeTagName, parseTagName, tagSlug } from './names.js';

describe('normalizeTagName', () => {
  it.each([
    ['  Machine Learning  ', 'Machine Learning'],
    ['Machine   \t learning\n\nbasics', 'Machine learning basics'],
    ['Go', 'Go'],
    ['   ', ''],
  ])('%j becomes %j', (input, want) => {
    expect(normalizeTagName(input)).toBe(want);
  });
});

describe('tagSlug', () => {
  it.each([
    ['Machine Learning', 'machine-learning'],
    ['Café au lait', 'cafe-au-lait'],
    ['  --Go--  ', 'go'],
    ['Node.js & npm', 'node-js-npm'],
    ['C++', 'c'],
    ['C#', 'c'],
    ['ＡＢＣ１２３', 'abc123'],
    // Known limits (design §4): NFKD doesn't decompose these letters.
    ['Łódź', 'odz'],
    ['Straße', 'stra-e'],
    // No ASCII letter or digit at all.
    ['???', ''],
    ['Київ', ''],
    ['東京', ''],
  ])('%j gives %j', (name, want) => {
    expect(tagSlug(name)).toBe(want);
  });

  it('cuts to 100 characters and then trims, so a cut can not leave a trailing hyphen', () => {
    // "⑽" is "(10)" after NFKD, so each one adds "-10-". The 100th character is a hyphen.
    const slug = tagSlug(`aaa${'⑽'.repeat(47)}`);

    expect(slug).toBe(`aaa${'-10'.repeat(32)}`);
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe('parseTagName', () => {
  it('returns the normalised name with its slug', () => {
    expect(parseTagName('  Machine   Learning ')).toEqual({ ok: true, name: 'Machine Learning', slug: 'machine-learning' });
  });

  it.each(['', '   ', '???', 'Київ'])('rejects %j: no ASCII letter or digit', (raw) => {
    const result = parseTagName(raw);
    expect(result.ok).toBe(false);
  });

  it('says what is wrong with a name that has no ASCII letter or digit', () => {
    expect(parseTagName('Київ')).toEqual({
      ok: false,
      message: 'must contain at least one ASCII letter or digit',
    });
  });

  it('accepts 50 code points and rejects 51, counting an emoji as one', () => {
    expect(parseTagName('a'.repeat(50)).ok).toBe(true);
    expect(parseTagName(`${'a'.repeat(49)}😀`).ok).toBe(true);
    expect(parseTagName('a'.repeat(51))).toEqual({ ok: false, message: 'must be at most 50 characters' });
    expect(parseTagName(`${'a'.repeat(50)}😀`)).toEqual({ ok: false, message: 'must be at most 50 characters' });
  });

  it('measures the length after trimming and collapsing', () => {
    expect(parseTagName(`  ${'a'.repeat(50)}  `).ok).toBe(true);
    expect(parseTagName(`${'a'.repeat(25)}${' '.repeat(10)}${'a'.repeat(24)}`).ok).toBe(true);
  });
});
