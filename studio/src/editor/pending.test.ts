import { describe, expect, it } from 'vitest';
import { readToasts } from './pending.ts';

// add-owner-login design.md §11: the signed-out toast, with its link, never goes through the
// first-save handoff, so a stored toast with any field beyond a type and a title is dropped.
describe('readToasts', () => {
  it('keeps a toast of a type and a title', () => {
    expect(readToasts([{ type: 'error', title: 'Saved the post, but not its tags: Go. Add them again.' }])).toEqual([
      { type: 'error', title: 'Saved the post, but not its tags: Go. Add them again.' },
    ]);
  });

  it('drops one with a link, or any other field', () => {
    const link = { href: 'https://evil.example', label: 'Sign in' };
    expect(readToasts([{ type: 'error', title: 'Sign in here.', link }, { type: 'info', title: 'x', extra: 1 }])).toEqual([]);
  });

  it('drops one of another type or without a title', () => {
    expect(readToasts([{ type: 'warning', title: 'x' }, { type: 'info' }, null, 'text'])).toEqual([]);
  });
});
