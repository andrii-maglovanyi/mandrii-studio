import type { AuthOptions } from '../auth/options.js';
import type { AuthStore } from '../auth/store.js';
import { unusedStore } from './unused-store.js';

/**
 * Auth for tests that aren't about auth: every request counts as signed in,
 * so the route tests keep sending no header (add-owner-login design.md §3).
 * The auth tests use the real check instead.
 */
export function testAuth(): AuthOptions {
  return { store: unusedStore<AuthStore>(), authenticateRequest: () => Promise.resolve('valid') };
}
