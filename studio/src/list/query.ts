import type { ListStudioPostsData } from '@mandrii/api-client';

type ApiQuery = NonNullable<ListStudioPostsData['query']>;
export type Status = NonNullable<ApiQuery['status']>;
export type Sort = NonNullable<ApiQuery['sort']>;
export type Order = NonNullable<ApiQuery['order']>;

/** The list's choices, with the API's defaults filled in for sort and order. */
export interface ListQuery {
  status?: Status;
  tag?: string;
  sort: Sort;
  order: Order;
  cursor?: string;
}

export type SearchParams = Record<string, string | string[] | undefined>;

export type ReadQuery = { kind: 'ok'; query: ListQuery } | { kind: 'invalid' };

export const defaultSort: Sort = 'updatedAt';
export const defaultOrder: Order = 'desc';

// The contract's values (api/openapi.yaml, GET /studio/posts). `satisfies Record<…, true>`
// makes these exhaustive: a value the contract adds or drops fails `npm run typecheck`.
const statuses = { draft: true, published: true } satisfies Record<Status, true>;
const sorts = { updatedAt: true, createdAt: true, publishedAt: true, title: true } satisfies Record<Sort, true>;
const orders = { desc: true, asc: true } satisfies Record<Order, true>;

/** The API's `tag` maxLength and `cursor` maxLength. */
const maxTagLength = 100;
const maxCursorLength = 400;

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

const names = ['status', 'tag', 'sort', 'order', 'cursor'] as const;

/** The five parameters' values, without empty ones; `undefined` if one is repeated. */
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
 * given", because the form's "All" option sends `status=`. The cursor is opaque
 * (api/README.md), so only its length is checked; the API answers 400 to a bad one.
 */
export function readListQuery(params: SearchParams): ReadQuery {
  const values = singleValues(params);
  if (values === undefined) return { kind: 'invalid' };

  const { status, tag, sort = defaultSort, order = defaultOrder, cursor } = values;
  if (status !== undefined && !isOneOf(statuses, status)) return { kind: 'invalid' };
  if (!isOneOf(sorts, sort) || !isOneOf(orders, order)) return { kind: 'invalid' };
  if (tag !== undefined && !isTagSlug(tag)) return { kind: 'invalid' };
  if (cursor !== undefined && cursor.length > maxCursorLength) return { kind: 'invalid' };

  return {
    kind: 'ok',
    query: { ...(status && { status }), ...(tag && { tag }), sort, order, ...(cursor && { cursor }) },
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
  add('sort', query.sort === defaultSort ? undefined : query.sort);
  add('order', query.order === defaultOrder ? undefined : query.order);
  add('cursor', query.cursor);
  return parts.length === 0 ? '/' : `/?${parts.join('&')}`;
}
