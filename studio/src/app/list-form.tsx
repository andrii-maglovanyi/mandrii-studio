import type { ListQuery } from '../list/query.ts';

const field = 'grid gap-1 text-sm text-muted-foreground';

/** The three selects and the button: at least 44 px tall. */
const control = 'min-h-11 rounded-md border px-3 text-base';
const select = `${control} border-border bg-background text-foreground`;

/**
 * The status, sort and order choices, sent with GET to `/`. It sends no cursor, so
 * choosing again starts from the first page, and it keeps an active tag. "All" sends an
 * empty `status`, which counts as not given. Native controls: no JavaScript needed.
 */
export function ListForm({ query }: Readonly<{ query: ListQuery }>) {
  return (
    <form className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3" method="get" action="/">
      {query.tag !== undefined && <input type="hidden" name="tag" value={query.tag} />}
      <label className={field}>
        <span>Status</span>
        <select className={select} name="status" defaultValue={query.status ?? ''}>
          <option value="">All</option>
          <option value="draft">Drafts</option>
          <option value="published">Published</option>
        </select>
      </label>
      <label className={field}>
        <span>Sort by</span>
        <select className={select} name="sort" defaultValue={query.sort}>
          <option value="updatedAt">Last updated</option>
          <option value="createdAt">Created</option>
          <option value="publishedAt">First published</option>
        </select>
      </label>
      <label className={field}>
        <span>Order</span>
        <select className={select} name="order" defaultValue={query.order}>
          <option value="desc">Newest first</option>
          <option value="asc">Oldest first</option>
        </select>
      </label>
      <button
        className={`${control} cursor-pointer border-primary bg-primary font-semibold text-primary-foreground hover:bg-primary-hover`}
        type="submit"
      >
        Show
      </button>
    </form>
  );
}
