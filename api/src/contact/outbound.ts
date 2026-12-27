/**
 * What went wrong with an outbound call, in words safe to log. Never the
 * URL, a header, the body or the raw error: the Telegram bot token is in its
 * URL and the Resend key in a header, and fetch errors can carry either
 * (design.md §7).
 */
export type CallFailure = 'timeout' | 'network' | 'invalid-response' | `http-${number}`;

export type JsonAnswer = { ok: true; json: unknown } | { ok: false; outcome: CallFailure };

export interface PostOptions {
  timeoutMs: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * POSTs and reads a JSON answer. A 2xx answer whose body isn't JSON is
 * `invalid-response`. Redirects are refused: a redirected POST would carry
 * the secret somewhere else. The body is always read or cancelled, so the
 * connection can be reused. Never throws.
 */
export async function readJson(url: string, { timeoutMs, headers, body }: PostOptions): Promise<JsonAnswer> {
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers, body, redirect: 'error', signal });
  } catch {
    return { ok: false, outcome: signal.aborted ? 'timeout' : 'network' };
  }
  if (response.status < 200 || response.status > 299) {
    await response.body?.cancel().catch(() => {});
    return { ok: false, outcome: `http-${response.status}` };
  }
  let text: string;
  try {
    text = await response.text();
  } catch {
    return { ok: false, outcome: signal.aborted ? 'timeout' : 'network' };
  }
  try {
    return { ok: true, json: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, outcome: 'invalid-response' };
  }
}
