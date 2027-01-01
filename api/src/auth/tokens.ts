import { createHash, randomBytes } from 'node:crypto';

// Sign-in link and session tokens (add-owner-login design.md §2): 32 random
// bytes, written in base64url. Only their SHA-256 hash is stored. A fast hash
// is enough: a 256-bit random token can't be guessed, so a slow one (bcrypt,
// Argon2) would add cost and no protection.

const tokenBytes = 32;

/** What a token looks like: 43 base64url characters, no padding. */
export const tokenPattern = '^[A-Za-z0-9_-]{43}$';
const tokenRegex = new RegExp(tokenPattern);

/** A new token from the operating system's secure random source. */
export function newToken(): string {
  return randomBytes(tokenBytes).toString('base64url');
}

/** The SHA-256 hash the database stores in place of the token. */
export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/** Whether a value could be a token at all; anything else is treated as none. */
export function isTokenShape(value: string): boolean {
  return tokenRegex.test(value);
}
