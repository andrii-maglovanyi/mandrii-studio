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

export type PostDate = { label: 'Updated' | 'Created' | 'First published'; iso: string } | { label: 'Not published' };

/**
 * The date the list is sorted by, with its label. An unpublished post keeps its first
 * publication date, hence "First published"; a post never published has none.
 */
export function postDate(post: Pick<StudioPostSummary, 'updatedAt' | 'createdAt' | 'publishedAt'>, sort: Sort): PostDate {
  switch (sort) {
    case 'updatedAt':
      return { label: 'Updated', iso: post.updatedAt };
    case 'createdAt':
      return { label: 'Created', iso: post.createdAt };
    case 'publishedAt':
      return post.publishedAt === null ? { label: 'Not published' } : { label: 'First published', iso: post.publishedAt };
  }
}
