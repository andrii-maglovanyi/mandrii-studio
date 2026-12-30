import type { StudioPostSummary } from '@mandrii/api-client';
import { formatDate, formatDateTime, formatRelative, postName, shownDate, type ShownDate, untitledDate } from '../format/date.ts';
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
  /**
   * The one date the list shows (add-studio-date-column design.md §5): a published
   * post's publication with no label, a draft's update labelled "Updated".
   */
  date: DateView & { label: ShownDate['label'] };
  /** The exact update time, for the phone's sheet. */
  updated: DateView;
  /** The sheet's publication line: null for a post never published. */
  published: { label: 'Published' | 'First published'; exact: string } | null;
  /**
   * What depends on the status, as it reads once a publish or unpublish succeeds, so
   * the optimistic row's date and untitled name agree with its new status
   * (add-studio-date-column design.md §10).
   */
  toggled: StatusView;
}

/** The parts of a row that depend on its status. */
export type StatusView = Pick<RowView, 'status' | 'name' | 'actionsLabel' | 'viewHref' | 'untitled' | 'date' | 'updated' | 'published'>;

function dateView(iso: string, now: Date): DateView {
  return { text: formatRelative(iso, now), exact: formatDateTime(iso), iso };
}

function statusView(post: StudioPostSummary, now: Date, siteUrl?: string): StatusView {
  const shown = shownDate(post);
  const untitledIso = untitledDate(post);
  return {
    status: post.status,
    name: postName(post),
    actionsLabel: `Actions for ${post.title ?? 'the post from ' + formatDate(untitledIso)}`,
    viewHref: post.status === 'published' && siteUrl ? `${siteUrl}/posts/${encodeURIComponent(post.slug)}` : null,
    untitled: post.title === null ? { text: formatDate(untitledIso), iso: untitledIso } : null,
    date: { label: shown.label, ...dateView(shown.iso, now) },
    updated: dateView(post.updatedAt, now),
    published:
      post.publishedAt === null
        ? null
        : { label: post.status === 'published' ? 'Published' : 'First published', exact: formatDateTime(post.publishedAt) },
  };
}

/**
 * The post as the API leaves it after a publish or unpublish at `now`: publishing keeps
 * a first publication date (or sets one) and both set the update time, as the API's
 * store does (api/src/posts/postgres-store.ts).
 */
function toggledPost(post: StudioPostSummary, now: Date): StudioPostSummary {
  const at = now.toISOString();
  return post.status === 'draft'
    ? { ...post, status: 'published', publishedAt: post.publishedAt ?? at, updatedAt: at }
    : { ...post, status: 'draft', updatedAt: at };
}

export function rowView(post: StudioPostSummary, query: ListQuery, now: Date, siteUrl?: string): RowView {
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    tags: post.tags.map((tag) => ({ name: tag.name, href: listHref({ ...query, tag: tag.slug, cursor: undefined }) })),
    ...statusView(post, now, siteUrl),
    toggled: statusView(toggledPost(post, now), now, siteUrl),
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
  return { title: view('title'), date: view('date') };
}

/** The four sort choices of the phone's sort sheet, in order (design.md §7). Date shows an arrow for its order. */
const sortChoices: readonly { sort: Sort; order: Order; label: string; short: string }[] = [
  { sort: 'date', order: 'desc', label: 'Date, newest first', short: 'Date' },
  { sort: 'date', order: 'asc', label: 'Date, oldest first', short: 'Date' },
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
