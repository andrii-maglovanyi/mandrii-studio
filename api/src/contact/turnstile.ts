import { readJson } from './outbound.js';

export interface TurnstileOptions {
  /** Base URL; siteverify is at /turnstile/v0/siteverify under it. */
  url: string;
  secret: string;
  /** 5 s by default. */
  timeoutMs?: number;
}

/** The outcome logged when the check can't be done. */
export type TurnstileOutcome = 'timeout' | 'network' | 'invalid-response' | `http-${number}` | 'error-codes';

export type TurnstileResult =
  | { result: 'passed' }
  /** Cloudflare says the token itself is bad: missing, invalid, expired or spent. */
  | { result: 'rejected' }
  /**
   * The check couldn't be done. `errorCodes` is set when Cloudflare named a
   * problem on our side or its own (a wrong secret, a bad request, an
   * internal error): our configuration may be wrong, so it's an error.
   */
  | { result: 'unavailable'; outcome: TurnstileOutcome; errorCodes?: string[] };

export const realTurnstileUrl = 'https://challenges.cloudflare.com';

// Cloudflare's codes for a problem with the token itself (design.md §3).
const tokenCodes = new Set(['missing-input-response', 'invalid-input-response', 'timeout-or-duplicate']);

/** Cloudflare's codes are short; cap them anyway, since they're logged. */
function errorCodesOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((code): code is string => typeof code === 'string').slice(0, 10).map((code) => code.slice(0, 64));
}

/**
 * Asks Cloudflare siteverify whether `token` is a real visitor's
 * (design.md §3). Never throws: every failure is a result, so the route
 * decides the answer and fails closed.
 */
export async function verifyTurnstile(
  { url, secret, timeoutMs = 5_000 }: TurnstileOptions,
  token: string,
  remoteIp: string,
): Promise<TurnstileResult> {
  const answer = await readJson(`${url}/turnstile/v0/siteverify`, {
    timeoutMs,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret, response: token, remoteip: remoteIp }),
  });
  if (!answer.ok) return { result: 'unavailable', outcome: answer.outcome };

  const body = answer.json;
  if (typeof body !== 'object' || body === null || typeof (body as { success?: unknown }).success !== 'boolean') {
    return { result: 'unavailable', outcome: 'invalid-response' };
  }
  const { success, 'error-codes': rawCodes } = body as { success: boolean; 'error-codes'?: unknown };
  if (success) return { result: 'passed' };
  const errorCodes = errorCodesOf(rawCodes);
  if (errorCodes.length > 0 && errorCodes.every((code) => tokenCodes.has(code))) return { result: 'rejected' };
  return { result: 'unavailable', outcome: 'error-codes', errorCodes };
}
