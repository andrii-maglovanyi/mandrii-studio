import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatRelative, formatShortDate, postName, shownDate, untitledDate } from './date.ts';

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

describe('formatDate', () => {
  it('gives the London day with the full month name in winter (GMT)', () => {
    expect(formatDate('2026-12-27T23:30:00.000Z')).toBe('27 December 2026');
  });

  it('gives the next London day in summer (BST)', () => {
    expect(formatDate('2026-06-30T23:30:00.000Z')).toBe('1 July 2026');
  });
});

describe('untitledDate', () => {
  it('is the creation time of a draft never published', () => {
    expect(untitledDate({ status: 'draft', createdAt: '2026-12-27T23:30:00.000Z', publishedAt: null })).toBe('2026-12-27T23:30:00.000Z');
  });

  it('is the publication time of a published post', () => {
    expect(untitledDate({ status: 'published', createdAt: '2027-01-01T09:00:00.000Z', publishedAt: '2027-01-05T09:00:00.000Z' })).toBe(
      '2027-01-05T09:00:00.000Z',
    );
  });

  it('is the creation time of a draft that was once published', () => {
    expect(untitledDate({ status: 'draft', createdAt: '2027-01-01T09:00:00.000Z', publishedAt: '2027-01-05T09:00:00.000Z' })).toBe(
      '2027-01-01T09:00:00.000Z',
    );
  });
});

describe('shownDate', () => {
  const dates = {
    createdAt: '2026-11-30T09:00:00.000Z',
    updatedAt: '2026-12-27T23:30:00.000Z',
    publishedAt: '2026-12-01T09:00:00.000Z',
  };

  it('is a published post\'s publication time, with no label, also after a later edit', () => {
    expect(shownDate({ ...dates, status: 'published' })).toEqual({ label: null, iso: '2026-12-01T09:00:00.000Z' });
  });

  it('is a draft\'s update time, labelled Updated', () => {
    expect(shownDate({ ...dates, status: 'draft', publishedAt: null })).toEqual({ label: 'Updated', iso: '2026-12-27T23:30:00.000Z' });
  });

  it('is the update time of a draft that was once published, not its old publication', () => {
    expect(shownDate({ ...dates, status: 'draft' })).toEqual({ label: 'Updated', iso: '2026-12-27T23:30:00.000Z' });
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-12-28T12:00:00.000Z');
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  it.each([
    ['under a minute', ago(59_999), 'just now'],
    ['a future time', ago(-5 * minute), 'just now'],
    ['one minute', ago(minute), '1 minute ago'],
    ['59 minutes', ago(59 * minute + 59_999), '59 minutes ago'],
    ['one hour', ago(hour), '1 hour ago'],
    ['23 hours', ago(23 * hour + 59 * minute), '23 hours ago'],
    ['one day', ago(day), '1 day ago'],
    ['six days 23:59', ago(7 * day - minute), '6 days ago'],
    ['exactly seven days', ago(7 * day), '21 Dec 2026'],
  ])('says %s', (_name, iso, text) => {
    expect(formatRelative(iso, now)).toBe(text);
  });
});

describe('formatShortDate', () => {
  it('gives the London day in winter (GMT)', () => {
    expect(formatShortDate('2026-12-27T23:30:00.000Z')).toBe('27 Dec 2026');
  });

  it('gives the next London day in summer (BST)', () => {
    expect(formatShortDate('2026-06-30T23:30:00.000Z')).toBe('1 Jul 2026');
  });
});

describe('postName', () => {
  it('quotes the title', () => {
    expect(postName({ title: 'Hello', status: 'draft', createdAt: '2026-12-27T23:30:00.000Z', publishedAt: null })).toBe('"Hello"');
  });

  it('names an untitled post by its date', () => {
    expect(postName({ title: null, status: 'draft', createdAt: '2026-12-27T23:30:00.000Z', publishedAt: null })).toBe('the post from 27 December 2026');
  });
});
