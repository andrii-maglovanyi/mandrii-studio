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
