import { describe, expect, it } from 'vitest';
import { formatDateTime, postDate } from './date.ts';

describe('formatDateTime', () => {
  it('shows London time in winter (GMT)', () => {
    expect(formatDateTime('2026-12-27T23:30:00.000Z')).toBe('27 Dec 2026, 23:30');
  });

  it('shows London time in summer (BST), on the next day', () => {
    expect(formatDateTime('2026-06-30T23:30:00.000Z')).toBe('1 Jul 2026, 00:30');
  });

  it('uses 24-hour time with leading zeros', () => {
    expect(formatDateTime('2026-01-05T08:05:00.000Z')).toBe('5 Jan 2026, 08:05');
  });
});

describe('postDate', () => {
  const post = {
    createdAt: '2026-11-30T09:00:00.000Z',
    updatedAt: '2026-12-27T23:30:00.000Z',
    publishedAt: '2026-12-01T09:00:00.000Z',
  };

  it('gives the update time when sorted by updatedAt', () => {
    expect(postDate(post, 'updatedAt')).toEqual({ label: 'Updated', iso: '2026-12-27T23:30:00.000Z' });
  });

  it('gives the creation time when sorted by createdAt', () => {
    expect(postDate(post, 'createdAt')).toEqual({ label: 'Created', iso: '2026-11-30T09:00:00.000Z' });
  });

  it('gives the first publication time when sorted by publishedAt', () => {
    expect(postDate(post, 'publishedAt')).toEqual({ label: 'First published', iso: '2026-12-01T09:00:00.000Z' });
  });

  it('says a never-published post is not published, sorted by publishedAt', () => {
    expect(postDate({ ...post, publishedAt: null }, 'publishedAt')).toEqual({ label: 'Not published' });
  });
});
