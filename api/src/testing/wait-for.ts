/**
 * Waits until `condition()` is true, checking every few milliseconds, and
 * fails after `timeoutMs`. Use instead of a fixed sleep: it returns as soon
 * as the thing has happened, and a slow machine only makes it wait longer.
 */
export async function waitFor(condition: () => boolean, what: string, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
