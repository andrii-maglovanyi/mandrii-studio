import type { ListQuery } from '../list/query.ts';
import styles from './posts.module.css';

/**
 * The status, sort and order choices, sent with GET to `/`. It sends no cursor, so
 * choosing again starts from the first page, and it keeps an active tag. "All" sends an
 * empty `status`, which counts as not given. Native controls: no JavaScript needed.
 */
export function ListForm({ query }: Readonly<{ query: ListQuery }>) {
  return (
    <form className={styles.form} method="get" action="/">
      {query.tag !== undefined && <input type="hidden" name="tag" value={query.tag} />}
      <label className={styles.field}>
        <span>Status</span>
        <select name="status" defaultValue={query.status ?? ''}>
          <option value="">All</option>
          <option value="draft">Drafts</option>
          <option value="published">Published</option>
        </select>
      </label>
      <label className={styles.field}>
        <span>Sort by</span>
        <select name="sort" defaultValue={query.sort}>
          <option value="updatedAt">Last updated</option>
          <option value="createdAt">Created</option>
          <option value="publishedAt">First published</option>
        </select>
      </label>
      <label className={styles.field}>
        <span>Order</span>
        <select name="order" defaultValue={query.order}>
          <option value="desc">Newest first</option>
          <option value="asc">Oldest first</option>
        </select>
      </label>
      <button className={styles.button} type="submit">
        Show
      </button>
    </form>
  );
}
