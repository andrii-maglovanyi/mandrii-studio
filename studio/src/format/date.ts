import type { StudioPostSummary } from '@mandrii/api-client';
import type { Sort } from '../list/query.ts';

// The owner's clock, whatever time zone the server runs in.
const londonDateTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/London',
});

/** `2026-12-27T23:30:00.000Z` → `27 Dec 2026, 23:30` (September is `Sept` in en-GB). */
export function formatDateTime(iso: string): string {
  return londonDateTime.format(new Date(iso));
}

const londonDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' });

/** `2026-12-27T23:30:00.000Z` → `27 December 2026`: the day an untitled post is named by. */
export function formatDate(iso: string): string {
  return londonDate.format(new Date(iso));
}

/**
 * The date a post without a title is named by: when it was first published, or created
 * if it never was. An unpublished post keeps its first publication date.
 */
export function untitledDate(post: Pick<StudioPostSummary, 'createdAt' | 'publishedAt'>): string {
  return post.publishedAt ?? post.createdAt;
}

export type PostDate = { label: 'Updated' | 'Created' | 'First published'; iso: string } | { label: 'Not published' };

/**
 * The date the list is sorted by (the update time when sorted by title), with its label. An unpublished post keeps its first
 * publication date, hence "First published"; a post never published has none.
 */
export function postDate(post: Pick<StudioPostSummary, 'updatedAt' | 'createdAt' | 'publishedAt'>, sort: Sort): PostDate {
  switch (sort) {
    // Sorted by title, a row still shows a date: the last update.
    case 'updatedAt':
    case 'title':
      return { label: 'Updated', iso: post.updatedAt };
    case 'createdAt':
      return { label: 'Created', iso: post.createdAt };
    case 'publishedAt':
      return post.publishedAt === null ? { label: 'Not published' } : { label: 'First published', iso: post.publishedAt };
  }
}

const relative = new Intl.RelativeTimeFormat('en-GB', { numeric: 'always' });
const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;

/**
 * How long ago `iso` was at `now`, the time of the request: "just now" under a
 * minute (or in the future, if clocks disagree), then minutes, hours and days,
 * and from 7 days the short London date. "1 day ago", never "yesterday", which
 * would be wrong for 30 hours ago late in the evening (design.md §8).
 */
export function formatRelative(iso: string, now: Date): string {
  const elapsed = now.getTime() - new Date(iso).getTime();
  if (elapsed < minuteMs) return 'just now';
  if (elapsed < hourMs) return relative.format(-Math.floor(elapsed / minuteMs), 'minute');
  if (elapsed < dayMs) return relative.format(-Math.floor(elapsed / hourMs), 'hour');
  if (elapsed < 7 * dayMs) return relative.format(-Math.floor(elapsed / dayMs), 'day');
  return formatShortDate(iso);
}

const londonShortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });

/** `2026-12-27T23:30:00.000Z` → `27 Dec 2026`, the London day. */
export function formatShortDate(iso: string): string {
  return londonShortDate.format(new Date(iso));
}

/**
 * How messages, the dialog and menu buttons name a post: its title in quotes,
 * or "the post from {date}" for an untitled post, with the date it is listed by.
 */
export function postName(post: Pick<StudioPostSummary, 'title' | 'createdAt' | 'publishedAt'>): string {
  return post.title === null ? `the post from ${formatDate(untitledDate(post))}` : `"${post.title}"`;
}
