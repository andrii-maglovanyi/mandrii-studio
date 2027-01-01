'use server';

import { createAuthApi, type LinkRequest } from '../../api/auth.ts';

/**
 * Asks the API to email the owner a sign-in link (add-owner-login design.md §7). A Server
 * Action is a public endpoint, so anything but a string is refused before the API is asked;
 * the API checks the address itself.
 */
export async function requestLink(email: unknown): Promise<LinkRequest> {
  if (typeof email !== 'string') return { kind: 'failed' };
  return createAuthApi({ baseUrl: process.env.API_URL }).requestLink(email);
}
