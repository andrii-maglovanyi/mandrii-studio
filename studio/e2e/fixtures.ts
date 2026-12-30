// What the fake API serves. Typed by the generated contract, so a contract change that
// breaks a fixture fails `npm run typecheck`.
import type { StudioPostCounts, StudioPostPage, StudioPostSummary } from '@mandrii/api-client';

/** The `detail` the fake API puts in every problem; no page may show it. */
export const secretDetail = 'fake-api-secret-detail';

const go = { slug: 'go', name: 'Go' };
const notes = { slug: 'notes', name: 'Notes' };

export const posts = {
  plans: {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Plans',
    slug: 'plans',
    status: 'draft',
    publishedAt: null,
    tags: [go],
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-28T14:05:00.000Z',
  },
  hello: {
    id: '00000000-0000-4000-8000-000000000002',
    title: 'Hello',
    slug: 'hello',
    status: 'published',
    publishedAt: '2026-12-01T09:00:00.000Z',
    tags: [go, notes],
    createdAt: '2026-11-30T09:00:00.000Z',
    updatedAt: '2026-12-27T23:30:00.000Z',
  },
  // Updated last of all but listed last: the studio must keep the API's order.
  zebra: {
    id: '00000000-0000-4000-8000-000000000003',
    title: 'Zebra',
    slug: 'zebra',
    status: 'published',
    publishedAt: '2027-01-02T10:00:00.000Z',
    tags: [],
    createdAt: '2027-01-02T09:00:00.000Z',
    updatedAt: '2027-01-02T10:00:00.000Z',
  },
  // A 60-character word with no break and the most tags a post can have, for phone widths.
  long: {
    id: '00000000-0000-4000-8000-000000000004',
    title: `A very long title with ${'x'.repeat(60)} in it, which must wrap on a phone screen`,
    slug: 'long',
    status: 'draft',
    publishedAt: null,
    tags: [
      { slug: 'machine-learning', name: 'Machine Learning' },
      { slug: 'travel', name: 'Travel' },
      { slug: 'ukrainian-food', name: 'Ukrainian Food' },
      { slug: 'photography', name: 'Photography' },
      { slug: 'notes', name: 'Notes' },
    ],
    createdAt: '2026-12-21T09:00:00.000Z',
    updatedAt: '2026-12-22T09:00:00.000Z',
  },
  // Posts without a title, named by their London date: a draft by its creation day
  // (23:30 UTC is still the 27th in winter), a published post by its publication day.
  untitledDraft: {
    id: '00000000-0000-4000-8000-000000000005',
    title: null,
    slug: 'sea-walk',
    status: 'draft',
    publishedAt: null,
    tags: [],
    createdAt: '2026-12-27T23:30:00.000Z',
    updatedAt: '2026-12-28T08:00:00.000Z',
  },
  untitledPublished: {
    id: '00000000-0000-4000-8000-000000000006',
    title: null,
    slug: 'new-year',
    status: 'published',
    publishedAt: '2027-01-05T09:00:00.000Z',
    tags: [],
    createdAt: '2027-01-01T09:00:00.000Z',
    updatedAt: '2027-01-05T09:00:00.000Z',
  },
  // The longest title a post can have, with five tags, for one-height rows.
  longest: {
    id: '00000000-0000-4000-8000-000000000008',
    title: `${'Long title '.repeat(18)}end ok`.slice(0, 200),
    slug: 'longest',
    status: 'published',
    publishedAt: '2026-12-02T09:00:00.000Z',
    tags: [
      { slug: 'code', name: 'Code' },
      { slug: 'nextjs', name: 'Next.js' },
      { slug: 'tailwind', name: 'Tailwind' },
      { slug: 'css', name: 'CSS' },
      { slug: 'studio', name: 'Studio' },
    ],
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-03T09:00:00.000Z',
  },
  // Published on 14 Dec and unpublished on 21 Dec: a draft that keeps its publishedAt.
  weekNotes: {
    id: '00000000-0000-4000-8000-000000000009',
    title: 'Week notes 51',
    slug: 'week-notes-51',
    status: 'draft',
    publishedAt: '2026-12-14T08:30:00.000Z',
    tags: [notes],
    createdAt: '2026-12-10T09:00:00.000Z',
    updatedAt: '2026-12-21T10:12:00.000Z',
  },
  // An untitled draft that was published and unpublished: named by its creation day.
  untitledUnpublished: {
    id: '00000000-0000-4000-8000-000000000010',
    title: null,
    slug: 'first-snow',
    status: 'draft',
    publishedAt: '2027-01-05T09:00:00.000Z',
    tags: [],
    createdAt: '2027-01-01T09:00:00.000Z',
    updatedAt: '2027-01-06T09:00:00.000Z',
  },
  // The longest slug a post can have, for phone widths.
  untitledLong: {
    id: '00000000-0000-4000-8000-000000000007',
    title: null,
    slug: `${'a'.repeat(49)}-${'b'.repeat(50)}`,
    status: 'draft',
    publishedAt: null,
    tags: [],
    createdAt: '2026-12-23T09:00:00.000Z',
    updatedAt: '2026-12-23T09:00:00.000Z',
  },
} satisfies Record<string, StudioPostSummary>;

/**
 * Pages the fake API answers, keyed by the query the studio is expected to send, with
 * its parameters sorted by name (`URLSearchParams.sort()`). Any other valid query gets
 * an empty page.
 */
export const pages = {
  '': { items: [posts.plans, posts.hello, posts.zebra], nextCursor: null },
  // The header sort scenarios.
  'order=asc': { items: [posts.hello, posts.plans, posts.zebra], nextCursor: null },
  'order=asc&sort=title': { items: [posts.hello, posts.plans, posts.zebra], nextCursor: null },
  'order=asc&status=draft': { items: [posts.plans], nextCursor: null },
  // The form scenarios.
  'status=draft': { items: [posts.plans], nextCursor: null },
  // The tag scenarios.
  'status=draft&tag=go': { items: [posts.plans], nextCursor: 'walk-2' },
  'cursor=walk-2&status=draft&tag=go': { items: [posts.long], nextCursor: null },
  'cursor=tag-start&status=draft': { items: [posts.plans], nextCursor: null },
  // The paging scenarios. Keys are URL-encoded, as URLSearchParams writes them.
  'sort=title&status=draft': { items: [posts.plans], nextCursor: 'drafts-2' },
  'cursor=drafts-2&sort=title&status=draft': { items: [posts.hello], nextCursor: null },
  // Outside the contract's cursor pattern, to check the studio encodes the link.
  'tag=notes': { items: [posts.hello], nextCursor: 'a+b/c=' },
  'cursor=a%2Bb%2Fc%3D&tag=notes': { items: [posts.zebra], nextCursor: null },
  // The phone-width scenario.
  'tag=long': { items: [posts.long, posts.untitledLong, posts.hello], nextCursor: 'long-2' },
  // The table-row scenarios: a 200-character title with five tags, no tags, untitled.
  'tag=rows': { items: [posts.longest, posts.zebra, posts.untitledDraft], nextCursor: null },
  // A draft updated late on a winter and a summer evening, to check British Summer Time.
  'tag=winter': { items: [{ ...posts.plans, updatedAt: '2026-12-27T23:30:00.000Z' }], nextCursor: null },
  'tag=summer': { items: [{ ...posts.plans, updatedAt: '2026-06-30T23:30:00.000Z' }], nextCursor: null },
  // A draft that was once published.
  'tag=unpublished': { items: [posts.weekNotes], nextCursor: null },
  // The search scenarios: a first page of drafts searched for "sea", sorted by title.
  'q=sea&sort=title&status=draft': { items: [posts.plans], nextCursor: 'sea-2' },
  'cursor=sea-2&q=sea&sort=title&status=draft': { items: [posts.long], nextCursor: null },
  'q=sea&status=draft': { items: [posts.plans], nextCursor: null },
  'q=sea': { items: [posts.plans, posts.hello], nextCursor: null },
  'q=sea&status=draft&tag=go': { items: [posts.plans], nextCursor: null },
  // The untitled-post scenarios.
  'tag=untitled': { items: [posts.untitledDraft, posts.untitledPublished, posts.hello, posts.untitledUnpublished], nextCursor: null },
} satisfies Record<string, StudioPostPage>;

export const emptyPage = { items: [], nextCursor: null } satisfies StudioPostPage;

/** What GET /studio/posts/counts answers by default, and for these queries (sorted, as for pages). */
export const defaultCounts = { draft: 7, published: 35 } satisfies StudioPostCounts;
export const counts = {
  'q=kyiv': { draft: 1, published: 2 },
} satisfies Record<string, StudioPostCounts>;

/** A search the counts call answers 500 for, while the list answers as usual. */
export const failingCountsSearch = 'countsboom';

/** A tag whose posts the fake API dates relative to each request, so relative dates don't age. */
export const recentTag = 'recent';

const hourMs = 3_600_000;

/**
 * The `recent` posts at `now`: a draft created 2 days and updated 2 hours ago, a post
 * published 3 days and updated 1 hour ago, and a draft updated 59½ minutes ago, whose
 * "Updated 59 minutes ago" is the longest date the list shows.
 */
export function recentPosts(now: number): StudioPostSummary[] {
  const ago = (ms: number) => new Date(now - ms).toISOString();
  return [
    { ...posts.plans, createdAt: ago(48 * hourMs), updatedAt: ago(2 * hourMs) },
    { ...posts.hello, publishedAt: ago(72 * hourMs), createdAt: ago(240 * hourMs), updatedAt: ago(hourMs) },
    { ...posts.long, createdAt: ago(5 * hourMs), updatedAt: ago(59.5 * 60_000) },
  ];
}

/** A tag the fake API answers 500 for. */
export const failingTag = 'boom';

/** A cursor the fake API rejects with 400, like one from another query. */
export const staleCursor = 'stale';
