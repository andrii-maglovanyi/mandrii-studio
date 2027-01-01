'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createAuthApi, type LinkRequest } from '../../api/auth.ts';
import { sessionCookie } from '../../api/posts.ts';

/** A link token's shape: 32 random bytes in base64url, as the API makes them. */
const tokenShape = /^[A-Za-z0-9_-]{43}$/;

/**
 * Asks the API to email the owner a sign-in link (add-owner-login design.md §7). A Server
 * Action is a public endpoint, so anything but a string is refused before the API is asked;
 * the API checks the address itself.
 */
export async function requestLink(email: unknown): Promise<LinkRequest> {
  if (typeof email !== 'string') return { kind: 'failed' };
  return createAuthApi({ baseUrl: process.env.API_URL }).requestLink(email);
}

/** What using a link tells the page when it doesn't sign in: the link is spent or bad, or try again. */
export type LinkOutcome = { kind: 'expired' } | { kind: 'failed' };

/**
 * Spends a sign-in link (add-owner-login design.md §7, §9): on success sets `__Host-session` to
 * the session's token until its expiry, then opens the list. Only pressing "Sign in" calls this,
 * so a mail scanner opening the link spends nothing.
 */
export async function finishSignIn(token: unknown): Promise<LinkOutcome> {
  if (typeof token !== 'string' || !tokenShape.test(token)) return { kind: 'expired' };
  const result = await createAuthApi({ baseUrl: process.env.API_URL }).spendLink(token);
  if (result.kind !== 'session') return result;
  (await cookies()).set({
    name: sessionCookie,
    value: result.token,
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    expires: result.expiresAt,
  });
  redirect('/');
}

/**
 * Signs out (add-owner-login design.md §7): ends the session in the API, waiting at most
 * 2 seconds, then expires the cookie whatever the API answered and opens /sign-in. The object
 * form of delete() keeps Secure: the string form writes the expired cookie without it, and
 * browsers refuse a __Host- cookie without Secure, so the old one would stay.
 */
export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(sessionCookie)?.value;
  if (token !== undefined) await createAuthApi({ baseUrl: process.env.API_URL, timeoutMs: 2_000 }).endSession(token);
  jar.delete({ name: sessionCookie, path: '/', secure: true, httpOnly: true, sameSite: 'lax' });
  redirect('/sign-in?signed-out=1');
}
