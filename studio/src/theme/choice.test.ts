import { describe, expect, it } from 'vitest';
import { parseTheme } from './choice.ts';

describe('parseTheme', () => {
  it('reads light and dark', () => {
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
  });

  it('counts a missing cookie as System', () => {
    expect(parseTheme(undefined)).toBe('system');
  });

  it('counts any other value as System, case included', () => {
    expect(parseTheme('blue')).toBe('system');
    expect(parseTheme('Dark')).toBe('system');
    expect(parseTheme('')).toBe('system');
    // System is never stored: the cookie is deleted instead.
    expect(parseTheme('system')).toBe('system');
  });
});
