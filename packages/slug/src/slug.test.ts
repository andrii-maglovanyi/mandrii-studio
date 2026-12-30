import { describe, expect, it } from 'vitest';
import { dateSlug, normalizeTagName, slugify } from './slug.js';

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

describe('slugify', () => {
  it.each([
    ['Machine Learning', 'machine-learning'],
    ['Café au lait', 'cafe-au-lait'],
    ['  --Go--  ', 'go'],
    ['Node.js & npm', 'node-js-npm'],
    ['C++', 'c'],
    ['C#', 'c'],
    ['ＡＢＣ１２３', 'abc123'],
    // Known limits (add-post-tags design §4): NFKD doesn't decompose these letters.
    ['Łódź', 'odz'],
    ['Straße', 'stra-e'],
    // No ASCII letter or digit at all.
    ['???', ''],
    ['Київ', ''],
    ['東京', ''],
  ])('%j gives %j', (text, want) => {
    expect(slugify(text)).toBe(want);
  });

  it('cuts to 100 characters and then trims, so a cut can not leave a trailing hyphen', () => {
    // "⑽" is "(10)" after NFKD, so each one adds "-10-". The 100th character is a hyphen.
    const slug = slugify(`aaa${'⑽'.repeat(47)}`);

    expect(slug).toBe(`aaa${'-10'.repeat(32)}`);
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe('dateSlug', () => {
  it.each([
    ['2026-12-30T12:00:00Z', '30-december-2026'],
    // 23:30 UTC on 30 June is 00:30 on 1 July in London (summer time).
    ['2027-06-30T23:30:00Z', '1-july-2027'],
    // In winter London is on UTC, so 23:30 is still the same day.
    ['2026-12-31T23:30:00Z', '31-december-2026'],
  ])('%s gives %s', (iso, want) => {
    expect(dateSlug(new Date(iso))).toBe(want);
  });
});
