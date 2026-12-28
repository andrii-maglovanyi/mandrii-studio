import { describe, expect, it } from 'vitest';
import { formatDate } from './date';
import { readCursor } from './cursor';

describe('readCursor', () => {
  it.each([
    ['absent', undefined, { kind: 'first-page' }],
    ['one value', 'b2xkZXI', { kind: 'cursor', cursor: 'b2xkZXI' }],
    ['empty', '', { kind: 'invalid' }],
    ['repeated', ['a', 'b'], { kind: 'invalid' }],
    ['repeated with one value', ['a'], { kind: 'invalid' }],
    ['longer than the API accepts (400)', 'a'.repeat(401), { kind: 'invalid' }],
    ['at the API\'s limit', 'a'.repeat(400), { kind: 'cursor', cursor: 'a'.repeat(400) }],
  ])('%s', (_name, value, expected) => {
    expect(readCursor(value)).toEqual(expected);
  });
});

describe('formatDate', () => {
  // vitest.config.ts runs tests with TZ=America/Los_Angeles, so a helper that used the
  // process's time zone would show the wrong day for these.
  it.each([
    ['late on a winter evening (London = UTC)', '2026-12-27T23:30:00.000Z', '27 December 2026'],
    ['just after midnight in winter', '2026-12-28T00:30:00.000Z', '28 December 2026'],
    ['just after midnight in summer (London = UTC+1)', '2026-06-30T23:30:00.000Z', '1 July 2026'],
  ])('%s', (_name, iso, expected) => {
    expect(formatDate(iso)).toBe(expected);
  });

  it('runs in a time zone other than London', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Los_Angeles');
  });
});
