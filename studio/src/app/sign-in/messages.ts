/** The sign-in page's words for a failed link request (add-owner-login specs/studio-sign-in "Sign-in page failures"). */

export const invalidEmailMessage = 'Use a full email address, like name@example.com.';
export const sendFailedMessage = "Couldn't send the sign-in email. Try again later.";

/** A 429's message: the wait from `Retry-After`, rounded up to whole minutes, at least one. */
export function rateLimitedMessage(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Too many sign-in emails. Try again in ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}
