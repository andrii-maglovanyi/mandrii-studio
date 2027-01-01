import type { AuthStore } from './store.js';

/** What a request's `Authorization` header amounts to. */
export type RequestAuthentication = 'valid' | 'missing' | 'invalid';

/** Sign-in by email: the owner's address, the studio's origin, and the contact form's Resend key and sender. */
export interface SignInSettings {
  ownerEmail: string;
  studioUrl: string;
  email: { apiKey: string; from: string };
}

/** What `buildApp` needs for owner login (add-owner-login design.md §3). */
export interface AuthOptions {
  store: AuthStore;
  /** Unset: sign-in by email is not set up, and the link route answers 503. */
  signIn?: SignInSettings;
  /** Tests only: the fake Resend's base URL. */
  urls?: { resend?: string };
  /** How long the sign-in email may take; 5 s by default. */
  emailTimeoutMs?: number;
  /** Tests only: a shorter window for the sign-in email limit. */
  rateLimit?: { max?: number; timeWindowMs?: number };
  /**
   * Tests only: replaces the whole decision about a request's `Authorization`
   * header, parsing included. `buildApp` refuses it in production.
   */
  authenticateRequest?: (authorization: string | undefined) => Promise<RequestAuthentication>;
}
