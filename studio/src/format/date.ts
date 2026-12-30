import type { StudioPostSummary } from '@mandrii/api-client';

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
 * The date a post without a title is named by: a published post's publication, a
 * draft's creation, also when it was once published, so once a post is a draft its
 * name never moves when it is edited. Publishing or unpublishing renames an untitled
 * post (add-studio-date-column design.md §5).
 */
export function untitledDate(post: Pick<StudioPostSummary, 'status' | 'createdAt' | 'publishedAt'>): string {
  return post.status === 'published' && post.publishedAt !== null ? post.publishedAt : post.createdAt;
}

export type ShownDate = { label: null | 'Updated'; iso: string };

/**
 * The one date the list shows for a post, whatever the sort (design.md §5): a
 * published post's publication, with no label as its status says Published; a
 * draft's last update, labelled. It goes by the status: a draft that was once
 * published keeps its publishedAt, but shows its update.
 */
export function shownDate(post: Pick<StudioPostSummary, 'status' | 'updatedAt' | 'publishedAt'>): ShownDate {
  return post.status === 'published' && post.publishedAt !== null
    ? { label: null, iso: post.publishedAt }
    : { label: 'Updated', iso: post.updatedAt };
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
export function postName(post: Pick<StudioPostSummary, 'title' | 'status' | 'createdAt' | 'publishedAt'>): string {
  return post.title === null ? `the post from ${formatDate(untitledDate(post))}` : `"${post.title}"`;
}
