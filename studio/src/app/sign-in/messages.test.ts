import { describe, expect, it } from 'vitest';
import { rateLimitedMessage } from './messages.ts';

// add-owner-login specs/studio-sign-in "Sign-in page failures": N from Retry-After, rounded up.
describe('the rate-limit message', () => {
  it.each([
    [540, 'Too many sign-in emails. Try again in 9 minutes.'],
    [541, 'Too many sign-in emails. Try again in 10 minutes.'],
    [60, 'Too many sign-in emails. Try again in 1 minute.'],
    [1, 'Too many sign-in emails. Try again in 1 minute.'],
    [61, 'Too many sign-in emails. Try again in 2 minutes.'],
  ])('says %i seconds as %j', (seconds, message) => {
    expect(rateLimitedMessage(seconds)).toBe(message);
  });
});
