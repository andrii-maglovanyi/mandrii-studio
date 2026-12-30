import type { ListStudioPostsData } from '@mandrii/api-client';

type ApiQuery = NonNullable<ListStudioPostsData['query']>;
export type Status = NonNullable<ApiQuery['status']>;
/**
 * The sorts the studio offers: the date it shows for each post, and the title
 * (add-studio-date-column design.md §4). The API also sorts by updatedAt,
 * createdAt and publishedAt, which the studio leaves out, so such a link is invalid.
 * `Extract` keeps this tied to the contract: a value it drops leaves this type short,
 * and `sorts` below fails `npm run typecheck`.
 */
export type Sort = Extract<NonNullable<ApiQuery['sort']>, 'date' | 'title'>;
export type Order = NonNullable<ApiQuery['order']>;

/** The list's choices, with the defaults (the API's too) filled in for sort and order. */
export interface ListQuery {
  status?: Status;
  tag?: string;
  /** The search, trimmed; never blank. */
  q?: string;
  sort: Sort;
  order: Order;
  cursor?: string;
}

export type SearchParams = Record<string, string | string[] | undefined>;

export type ReadQuery = { kind: 'ok'; query: ListQuery } | { kind: 'invalid' };

export const defaultSort: Sort = 'date';
export const defaultOrder: Order = 'desc';

// The contract's values (api/openapi.yaml, GET /studio/posts). `satisfies Record<…, true>`
// makes these exhaustive: a value the contract adds or drops fails `npm run typecheck`.
const statuses = { draft: true, published: true } satisfies Record<Status, true>;
const sorts = { date: true, title: true } satisfies Record<Sort, true>;
const orders = { desc: true, asc: true } satisfies Record<Order, true>;

/** The API's `tag` and `q` maxLength, and the studio list's `cursor` maxLength (api/openapi.yaml). */
const maxTagLength = 100;
const maxSearchLength = 100;
const maxCursorLength = 2048;

function isOneOf<T extends string>(values: Record<T, true>, value: string): value is T {
  return Object.hasOwn(values, value);
}

/**
 * Whether a tag slug matches the contract's pattern `^[a-z0-9]+(?:-[a-z0-9]+)*$` and
 * length: lower-case letters, digits and single inner hyphens, at most 100 characters.
 * Kept in step with api/openapi.yaml by hand; written without the nested regex.
 */
function isTagSlug(tag: string) {
  if (tag.length > maxTagLength || !/^[a-z0-9-]+$/.test(tag)) return false;
  return !tag.startsWith('-') && !tag.endsWith('-') && !tag.includes('--');
}

const names = ['status', 'tag', 'q', 'sort', 'order', 'cursor'] as const;

/** The list's parameters' values, without empty ones; `undefined` if one is repeated. */
function singleValues(params: SearchParams) {
  const values: Partial<Record<(typeof names)[number], string>> = {};
  for (const name of names) {
    const value = params[name];
    if (Array.isArray(value)) return undefined;
    if (value !== undefined && value !== '') values[name] = value;
  }
  return values;
}

/**
 * Reads the list's parameters from the page's address. Other parameters are ignored and
 * never sent to the API, which would answer 400. A parameter given more than once is
 * invalid, empty values included (`?status=&status=draft`); a single empty value is "not
 * given", as a hand-edited or old link may carry `status=`. The cursor is opaque
 * (api/README.md), so only its length is checked; the API answers 400 to a bad one.
 */
export function readListQuery(params: SearchParams): ReadQuery {
  const values = singleValues(params);
  if (values === undefined) return { kind: 'invalid' };

  const { status, tag, sort = defaultSort, order = defaultOrder, cursor } = values;
  const search = readSearch(values.q);
  if (!search.ok) return { kind: 'invalid' };
  if (status !== undefined && !isOneOf(statuses, status)) return { kind: 'invalid' };
  if (!isOneOf(sorts, sort) || !isOneOf(orders, order)) return { kind: 'invalid' };
  if (tag !== undefined && !isTagSlug(tag)) return { kind: 'invalid' };
  if (cursor !== undefined && cursor.length > maxCursorLength) return { kind: 'invalid' };

  return {
    kind: 'ok',
    query: { ...(status && { status }), ...(tag && { tag }), ...(search.q && { q: search.q }), sort, order, ...(cursor && { cursor }) },
  };
}

/**
 * The list's address for these choices: `/` plus the values that differ from the
 * defaults, in a fixed order, each URL-encoded. Every link on the list is built here, so
 * they agree on what a default is.
 */
export function listHref(query: ListQuery): string {
  const parts: string[] = [];
  const add = (name: string, value: string | undefined) => {
    if (value !== undefined) parts.push(`${name}=${encodeURIComponent(value)}`);
  };
  add('status', query.status);
  add('tag', query.tag);
  add('q', query.q);
  add('sort', query.sort === defaultSort ? undefined : query.sort);
  add('order', query.order === defaultOrder ? undefined : query.order);
  add('cursor', query.cursor);
  return parts.length === 0 ? '/' : `/?${parts.join('&')}`;
}

/**
 * The search as the API will get it: trimmed, and left out when blank (the API
 * answers 400 to a blank `q`). Not ok when the API would reject it: over 100
 * characters, counted by code point as the API's schema counts them, or holding
 * NUL.
 */
function readSearch(q: string | undefined): { ok: true; q?: string } | { ok: false } {
  if (q === undefined) return { ok: true };
  if (q.includes('\u0000')) return { ok: false };
  const trimmed = q.trim();
  if (trimmed === '') return { ok: true };
  return [...trimmed].length > maxSearchLength ? { ok: false } : { ok: true, q: trimmed };
}

function nextOrder(query: ListQuery, column: Sort): Order {
  if (query.sort === column) return query.order === 'desc' ? 'asc' : 'desc';
  return column === 'title' ? 'asc' : 'desc';
}

/**
 * Where a sortable column's header links: the sorted column reverses its order;
 * another starts A to Z for the title and newest first for a date. The status,
 * tag and search stay, and the list starts again from the first page.
 */
export function sortLink(query: ListQuery, column: Sort): string {
  return listHref({ ...query, sort: column, order: nextOrder(query, column), cursor: undefined });
}
