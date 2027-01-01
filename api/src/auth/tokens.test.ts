import { describe, expect, it } from 'vitest';
import { hashToken, isTokenShape, newToken } from './tokens.js';

describe('tokens', () => {
  it('makes 43 base64url characters (32 random bytes)', () => {
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
  });

  it('makes a different token every time', () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newToken()));
    expect(tokens.size).toBe(1000);
  });

  it('hashes with SHA-256', () => {
    // sha256("abc"), FIPS 180-2 appendix B.1.
    expect(hashToken('abc').toString('hex')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it.each([
    ['43 base64url characters', 'a'.repeat(42) + '_', true],
    ['with a hyphen', '-'.repeat(43), true],
    ['42 characters', 'a'.repeat(42), false],
    ['44 characters', 'a'.repeat(44), false],
    ['a plus sign', 'a'.repeat(42) + '+', false],
    ['a slash', 'a'.repeat(42) + '/', false],
    ['padding', 'a'.repeat(42) + '=', false],
    ['empty', '', false],
  ])('treats %s as a token: %s', (_name, value, expected) => {
    expect(isTokenShape(value)).toBe(expected);
  });
});
