// What the fake API serves. Typed by the generated contract, so a contract change that
// breaks a fixture fails `npm run typecheck`.
import type { PostPage, PostSummary, PublicPost } from '@mandrii/api-client';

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
  // Requested only by the cache test, and linked from nowhere, so prefetching can't touch it.
  'cache-probe': {
    slug: 'cache-probe',
    title: 'Cache probe',
    publishedAt: '2026-11-01T09:00:00.000Z',
    tags: [],
    body: 'Cached for 60 seconds.',
  },
  // Requested only by the preview-tag test, so its first request is a cache miss.
  'link-preview': {
    slug: 'link-preview',
    title: 'Link preview',
    publishedAt: '2026-12-26T08:30:00.000Z',
    tags: [],
    body: 'A post shared on another site.',
  },
  // Posts without a title, named by their London publication day (23:30 UTC is still the
  // 27th in winter, already 1 July in summer). Each is requested by its own tests only.
  untitled: {
    slug: 'untitled',
    title: null,
    publishedAt: '2026-12-27T23:30:00.000Z',
    tags: [{ slug: 'sea', name: 'Sea' }],
    body: 'Went to the sea today.',
  },
  'untitled-summer': {
    slug: 'untitled-summer',
    title: null,
    publishedAt: '2026-06-30T23:30:00.000Z',
    tags: [],
    body: 'A summer night.',
  },
  // Every Markdown rule the post page applies. Blank lines keep the raw HTML in its own
  // paragraphs: on one line, `<script>` would start an HTML block that swallows the text.
  markdown: {
    slug: 'markdown',
    title: 'Markdown',
    publishedAt: '2026-12-28T10:00:00.000Z',
    tags: [],
    body: [
      '**bold** text',
      '## Heading',
      '- one\n- two',
      '| a | b |\n| --- | --- |\n| 1 | 2 |',
      '<script>alert(1)</script>',
      'hi <b>bold</b> end',
      '[click](javascript:alert(1))',
      '![A diagram](http://127.0.0.1:4010/diagram.png)',
      '# One',
      '##### Five',
      '###### Six',
      '~~deleted~~ text',
      '- [x] done\n- [ ] to do',
      '[site](https://example.com/)',
      'Bare link: https://example.org/page',
      'Text with a note.[^1]',
      '[^1]: The note.',
    ].join('\n\n'),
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
  // Requested only by the tracking-parameter test.
  'utm-probe': { items: [summary(posts['first-post'])], nextCursor: null },
  // Requested only by the untitled-post list test.
  'untitled-probe': { items: [summary(posts.untitled), summary(posts['first-post'])], nextCursor: null },
  // Requested only by the cache test.
  'cache-probe': { items: [summary(posts['cache-probe'])], nextCursor: null },
} satisfies Record<string, PostPage>;

export const emptyPage = { items: [], nextCursor: null } satisfies PostPage;

/**
 * Posts whose answer changes after the fake API's first request for them, for the
 * refresh test: one is unpublished (404), one is edited, and for one the API breaks
 * (500). Each is requested by that test only.
 */
const firstVersion = (slug: string, title: string): PublicPost => ({
  slug,
  title,
  publishedAt: '2026-10-01T09:00:00.000Z',
  tags: [],
  body: 'The first version.',
});

export const changingPosts = {
  unpublished: { first: firstVersion('unpublished', 'Unpublished later'), later: 404 },
  edited: {
    first: firstVersion('edited', 'Edited later'),
    later: { ...firstVersion('edited', 'Edited later'), body: 'The second version.' },
  },
  'api-breaks': { first: firstVersion('api-breaks', 'API breaks later'), later: 500 },
} satisfies Record<string, { first: PublicPost; later: PublicPost | 404 | 500 }>;

/** A cursor the fake API answers with 500. */
export const failingCursor = 'boom';
