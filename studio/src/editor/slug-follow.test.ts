import { describe, expect, it } from 'vitest';
import { followsTitle } from './slug-follow.ts';

const draft = { status: 'draft' as const, createdAt: '2026-12-27T23:30:00.000Z' };

describe('followsTitle', () => {
  it.each([
    ['the title’s slug', 'Plans', 'plans'],
    ['the title’s slug with a number', 'Plans', 'plans-2'],
    ['the title’s slug with a larger number', 'Café au lait', 'cafe-au-lait-12'],
    ['an untitled post’s London creation day', null, '27-december-2026'],
    ['that day with a number', null, '27-december-2026-3'],
    ['a title with no ASCII letters, on its creation day', 'Київ', '27-december-2026'],
  ])('follows: %s', (_name, title, slug) => {
    expect(followsTitle({ ...draft, title, slug })).toBe(true);
  });

  it.each([
    ['a hand-made slug', 'Tea', 'coffee'],
    ['the title’s slug with more after it', 'Plans', 'plans-for-2027'],
    ['a number that is not a suffix', 'Plans', 'plans2'],
    ['another day', null, '28-december-2026'],
    ['an untitled post with its own slug', null, 'sea-walk'],
  ])('doesn’t follow: %s', (_name, title, slug) => {
    expect(followsTitle({ ...draft, title, slug })).toBe(false);
  });

  it('never follows on a published post, whose slug is frozen', () => {
    expect(followsTitle({ ...draft, status: 'published', title: 'Plans', slug: 'plans' })).toBe(false);
  });
});
