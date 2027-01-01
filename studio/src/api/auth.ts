import { requestSignInLink } from '@mandrii/api-client';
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

/** Whether a 400's problem names the `email` field; only the field names are read. */
function namesEmail(error: unknown): boolean {
  const errors = (error as { errors?: unknown } | undefined)?.errors;
  return Array.isArray(errors) && errors.some((entry) => (entry as { field?: unknown } | null)?.field === 'email');
}

/** The studio's calls to `/auth` that need no session. */
export function createAuthApi({ baseUrl, fetch, timeoutMs = defaultTimeoutMs }: AuthApiOptions) {
  return {
    async requestLink(email: string): Promise<LinkRequest> {
      if (!baseUrl) return { kind: 'failed' };
      let base = baseUrl;
      while (base.endsWith('/')) base = base.slice(0, -1);
      const client = createClient(createConfig({ baseUrl: base, ...(fetch && { fetch }) }));
      try {
        const { response, error } = await requestSignInLink({ client, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs), body: { email } });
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
