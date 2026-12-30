import { describe, expect, it } from 'vitest';
import { parseTagName } from './names.js';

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
