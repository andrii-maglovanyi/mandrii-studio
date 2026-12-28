// What the fake API serves. Typed by the generated contract, so a contract change that
// breaks a fixture fails `npm run typecheck`.
import type { StudioPostPage, StudioPostSummary } from '@mandrii/api-client';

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
} satisfies Record<string, StudioPostSummary>;

/**
 * Pages the fake API answers, keyed by the query the studio is expected to send, with
 * its parameters sorted by name (`URLSearchParams.sort()`). Any other valid query gets
 * an empty page.
 */
export const pages = {
  '': { items: [posts.plans, posts.hello, posts.zebra], nextCursor: null },
  // The form scenarios.
  'order=asc&sort=createdAt&status=draft': { items: [posts.plans], nextCursor: null },
  'status=draft': { items: [posts.plans], nextCursor: null },
  // The tag scenarios.
  'status=draft&tag=go': { items: [posts.plans], nextCursor: 'walk-2' },
  'cursor=walk-2&status=draft&tag=go': { items: [posts.long], nextCursor: null },
  'cursor=tag-start&status=draft': { items: [posts.plans], nextCursor: null },
  // The paging scenarios. Keys are URL-encoded, as URLSearchParams writes them.
  'sort=createdAt&status=draft': { items: [posts.plans], nextCursor: 'drafts-2' },
  'cursor=drafts-2&sort=createdAt&status=draft': { items: [posts.hello], nextCursor: null },
  // Outside the contract's cursor pattern, to check the studio encodes the link.
  'tag=notes': { items: [posts.hello], nextCursor: 'a+b/c=' },
  'cursor=a%2Bb%2Fc%3D&tag=notes': { items: [posts.zebra], nextCursor: null },
  // Sorted by first publication: a never-published draft says so.
  'sort=publishedAt': { items: [posts.hello, posts.plans], nextCursor: null },
  // The phone-width scenario.
  'tag=long': { items: [posts.long, posts.hello], nextCursor: 'long-2' },
} satisfies Record<string, StudioPostPage>;

export const emptyPage = { items: [], nextCursor: null } satisfies StudioPostPage;

/** A tag the fake API answers 500 for. */
export const failingTag = 'boom';

/** A cursor the fake API rejects with 400, like one from another query. */
export const staleCursor = 'stale';
