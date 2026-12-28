// What the fake API serves. Typed by the generated contract, so a contract change that
// breaks a fixture fails `npm run typecheck`.
import type { PostPage, PostSummary, PublicPost } from '../src/api/gen';

/** The `detail` the fake API puts in every problem; no page may show it. */
export const secretDetail = 'fake-api-secret-detail';

const go = { slug: 'go', name: 'Go' };
const notes = { slug: 'notes', name: 'Notes' };

export const posts = {
  'second-post': {
    slug: 'second-post',
    title: 'Second post',
    publishedAt: '2027-01-05T09:00:00.000Z',
    tags: [go, notes],
    body: 'The second post.',
  },
  'first-post': {
    slug: 'first-post',
    title: 'First post',
    publishedAt: '2027-01-01T09:00:00.000Z',
    tags: [],
    body: 'The first post.',
  },
  'older-post': {
    slug: 'older-post',
    title: 'Older post',
    publishedAt: '2026-12-20T09:00:00.000Z',
    tags: [notes],
    body: 'An older post.',
  },
  'oldest-post': {
    slug: 'oldest-post',
    title: 'Oldest post',
    publishedAt: '2026-12-01T09:00:00.000Z',
    tags: [],
    body: 'The oldest post.',
  },
  'hello-world': {
    slug: 'hello-world',
    title: 'Hello world',
    publishedAt: '2026-12-27T10:00:00.000Z',
    tags: [go],
    body: 'Hello from the first page of the site.',
  },
} satisfies Record<string, PublicPost>;

function summary({ slug, title, publishedAt, tags }: PublicPost): PostSummary {
  return { slug, title, publishedAt, tags };
}

/** Cursors the fake API answers 200 for; any other cursor gets 400, as from the real API. */
export const pages = {
  // The first page: no cursor.
  '': { items: [summary(posts['second-post']), summary(posts['first-post'])], nextCursor: 'page-2' },
  'page-2': { items: [summary(posts['older-post'])], nextCursor: 'page+3/=' },
  // Outside the contract's cursor pattern, to check the site encodes the link.
  'page+3/=': { items: [summary(posts['oldest-post'])], nextCursor: null },
} satisfies Record<string, PostPage>;

export const emptyPage = { items: [], nextCursor: null } satisfies PostPage;

/** A cursor the fake API answers with 500. */
export const failingCursor = 'boom';
