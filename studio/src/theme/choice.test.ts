import { describe, expect, it } from 'vitest';
import { parseTheme, themeCookie } from './choice.ts';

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

describe('themeCookie', () => {
  it('keeps Dark for a year over HTTP, with no Secure', () => {
    expect(themeCookie('dark', 'http:')).toBe('theme=dark; Path=/; Max-Age=31536000; SameSite=Lax');
  });

  it('adds Secure over HTTPS', () => {
    expect(themeCookie('light', 'https:')).toBe('theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
  });

  it('deletes the cookie for System', () => {
    expect(themeCookie('system', 'http:')).toBe('theme=; Path=/; Max-Age=0; SameSite=Lax');
    expect(themeCookie('system', 'https:')).toBe('theme=; Path=/; Max-Age=0; SameSite=Lax; Secure');
  });
});
