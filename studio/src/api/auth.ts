import { createSession, endSession, requestSignInLink } from '@mandrii/api-client';
import { createClient, createConfig } from '@mandrii/api-client/client';

/** How long a sign-in request may take before it counts as failed, as for the studio's other calls. */
const defaultTimeoutMs = 8_000;

export interface AuthApiOptions {
  /** The API's base URL; `API_URL` on the server. */
  baseUrl: string | undefined;
  /** Replaces the global fetch (tests). */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * A sign-in link request's outcome (add-owner-login design.md §7, §9): sent, an address the API's
 * own rule refuses (a 400 naming `email`), rate limited for this many seconds, or any other failure. Nothing the API wrote is kept.
 */
export type LinkRequest = { kind: 'sent' } | { kind: 'invalid-email' } | { kind: 'rate-limited'; seconds: number } | { kind: 'failed' };

/** Using a link (design.md §9): a session, a link the API refuses (invalid, used or expired), or any other failure. */
export type LinkUse = { kind: 'session'; token: string; expiresAt: Date } | { kind: 'expired' } | { kind: 'failed' };

/** Whether a 201's body is a session: a token and a valid expiry. */
function sessionOf(data: unknown): { token: string; expiresAt: Date } | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const { token, expiresAt } = data as Record<string, unknown>;
  if (typeof token !== 'string' || token === '' || typeof expiresAt !== 'string') return undefined;
  const at = new Date(expiresAt);
  return Number.isNaN(at.getTime()) ? undefined : { token, expiresAt: at };
}

/** Whether a 400's problem names the `email` field; only the field names are read. */
function namesEmail(error: unknown): boolean {
  const errors = (error as { errors?: unknown } | undefined)?.errors;
  return Array.isArray(errors) && errors.some((entry) => (entry as { field?: unknown } | null)?.field === 'email');
}

/** The studio's calls to `/auth` that need no session. */
export function createAuthApi({ baseUrl, fetch, timeoutMs = defaultTimeoutMs }: AuthApiOptions) {
  function request() {
    if (!baseUrl) return undefined;
    let base = baseUrl;
    while (base.endsWith('/')) base = base.slice(0, -1);
    const client = createClient(createConfig({ baseUrl: base, ...(fetch && { fetch }) }));
    return { client, cache: 'no-store' as const, signal: AbortSignal.timeout(timeoutMs) };
  }

  return {
    /** Spends a sign-in link's token for a session. */
    async spendLink(token: string): Promise<LinkUse> {
      const options = request();
      if (options === undefined) return { kind: 'failed' };
      try {
        const { data, response } = await createSession({ ...options, parseAs: 'json', body: { token } });
        const session = response?.status === 201 ? sessionOf(data) : undefined;
        if (session !== undefined) return { kind: 'session', ...session };
        return response?.status === 400 ? { kind: 'expired' } : { kind: 'failed' };
      } catch {
        return { kind: 'failed' };
      }
    },

    /** Ends the session in the API. Whatever the answer, or none, the caller forgets the cookie. */
    async endSession(token: string): Promise<void> {
      const options = request();
      if (options === undefined) return;
      await endSession({ ...options, headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
    },

    async requestLink(email: string): Promise<LinkRequest> {
      const options = request();
      if (options === undefined) return { kind: 'failed' };
      try {
        const { response, error } = await requestSignInLink({ ...options, body: { email } });
        if (response?.status === 202) return { kind: 'sent' };
        if (response?.status === 400 && namesEmail(error)) return { kind: 'invalid-email' };
        // A 429 without a usable Retry-After can't say how long to wait: a plain failure.
        const seconds = Number(response?.headers.get('retry-after') ?? '');
        if (response?.status === 429 && Number.isInteger(seconds) && seconds > 0) return { kind: 'rate-limited', seconds };
        return { kind: 'failed' };
      } catch {
        return { kind: 'failed' };
      }
    },
  };
}
