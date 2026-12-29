import type { StudioPostSummary } from '@mandrii/api-client';
import { formatDate, formatDateTime, formatRelative, postDate, postName, untitledDate } from '../format/date.ts';
import { listHref, sortLink, type ListQuery, type Order, type Sort } from './query.ts';

/** A date as the list shows it: relative text, the exact London time, the API's value. */
export interface DateView {
  text: string;
  exact: string;
  iso: string;
}

export interface TagView {
  name: string;
  href: string;
}

/**
 * One post as the list renders it, every string computed on the server from one
 * `now`, so the client never computes a date and hydration can't disagree
 * (design.md §8).
 */
export interface RowView {
  id: string;
  title: string | null;
  slug: string;
  status: StudioPostSummary['status'];
  /** "Hello" in quotes, or "the post from 27 December 2026". */
  name: string;
  /** The menu button's name: "Actions for Hello", "Actions for the post from 27 December 2026". */
  actionsLabel: string;
  /** The post on the public site, for published posts when SITE_URL is set. */
  viewHref: string | null;
  /** An untitled post's date, as its title (27 December 2026). */
  untitled: { text: string; iso: string } | null;
  tags: TagView[];
  updated: DateView;
  created: DateView;
  /** Null for a post never published. */
  published: DateView | null;
  /** The date the list is sorted by, for a phone row. */
  sorted: { label: string; date: DateView | null };
}

function dateView(iso: string, now: Date): DateView {
  return { text: formatRelative(iso, now), exact: formatDateTime(iso), iso };
}

export function rowView(post: StudioPostSummary, query: ListQuery, now: Date, siteUrl?: string): RowView {
  const sorted = postDate(post, query.sort);
  const untitledIso = untitledDate(post);
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    status: post.status,
    name: postName(post),
    actionsLabel: `Actions for ${post.title ?? 'the post from ' + formatDate(untitledIso)}`,
    viewHref: post.status === 'published' && siteUrl ? `${siteUrl}/posts/${encodeURIComponent(post.slug)}` : null,
    untitled: post.title === null ? { text: formatDate(untitledIso), iso: untitledIso } : null,
    tags: post.tags.map((tag) => ({ name: tag.name, href: listHref({ ...query, tag: tag.slug, cursor: undefined }) })),
    updated: dateView(post.updatedAt, now),
    created: dateView(post.createdAt, now),
    published: post.publishedAt === null ? null : dateView(post.publishedAt, now),
    sorted: { label: sorted.label, date: 'iso' in sorted ? dateView(sorted.iso, now) : null },
  };
}

/** A sortable column's header: its link and, when the list is sorted by it, the order. */
export interface HeaderView {
  href: string;
  sorted: Order | null;
}

export type SortableColumn = Sort;

export function headerViews(query: ListQuery): Record<SortableColumn, HeaderView> {
  const view = (column: Sort): HeaderView => ({ href: sortLink(query, column), sorted: query.sort === column ? query.order : null });
  return { title: view('title'), updatedAt: view('updatedAt'), createdAt: view('createdAt'), publishedAt: view('publishedAt') };
}

/** The eight sort choices of the phone's sort sheet, in order. Dates show an arrow for their order. */
const sortChoices: readonly { sort: Sort; order: Order; label: string; short: string }[] = [
  { sort: 'updatedAt', order: 'desc', label: 'Last updated, newest first', short: 'Updated' },
  { sort: 'updatedAt', order: 'asc', label: 'Last updated, oldest first', short: 'Updated' },
  { sort: 'createdAt', order: 'desc', label: 'Created, newest first', short: 'Created' },
  { sort: 'createdAt', order: 'asc', label: 'Created, oldest first', short: 'Created' },
  { sort: 'publishedAt', order: 'desc', label: 'Published, newest first', short: 'Published' },
  { sort: 'publishedAt', order: 'asc', label: 'Published, oldest first', short: 'Published' },
  { sort: 'title', order: 'asc', label: 'Title, A to Z', short: 'Title A–Z' },
  { sort: 'title', order: 'desc', label: 'Title, Z to A', short: 'Title Z–A' },
];

export interface SortChoiceView {
  label: string;
  /** The sort in short, for the button; dates add an arrow for the order. */
  short: string;
  arrow: 'down' | 'up' | null;
  href: string;
  current: boolean;
}

function arrowFor(sort: Sort, order: Order): SortChoiceView['arrow'] {
  if (sort === 'title') return null;
  return order === 'desc' ? 'down' : 'up';
}

export function sortChoiceViews(query: ListQuery): SortChoiceView[] {
  return sortChoices.map(({ sort, order, label, short }) => ({
    label,
    short,
    arrow: arrowFor(sort, order),
    href: listHref({ ...query, sort, order, cursor: undefined }),
    current: query.sort === sort && query.order === order,
  }));
}
