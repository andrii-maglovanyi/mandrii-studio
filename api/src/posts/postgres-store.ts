import { type Kysely, type RawBuilder, type Selectable, sql, type Transaction } from 'kysely';
import { dateSlug, slugify } from '@mandrii/slug';
import type { Database, PostStatus, PostsTable } from '../db/types.js';
import type { Page, PageRequest, Post, PostStore, PublishedPost, PublishedPostSummary, StudioPostQuery, StudioPostSummary, TagRef } from './store.js';

// Ids are UUIDs, and the API only hands out the lowercase form. Anything else
// can't be a post, so it's "not found" without a query: Postgres would reject
// it as invalid uuid syntax (22P02), which would become a 500.
const postId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const columns = ['id', 'title', 'slug', 'body', 'status', 'published_at', 'created_at', 'updated_at'] as const;

/**
 * The post's tags as one JSON array, computed inside the same statement as the
 * post, so a reader sees one snapshot (design.md §5). The order doesn't depend
 * on the database's locale: lowercase name, by code point. Names are unique
 * ignoring case, so two tags never tie.
 */
const tagsColumn = sql<TagRef[]>`COALESCE(
  (SELECT json_agg(json_build_object('slug', t.slug, 'name', t.name) ORDER BY lower(t.name) COLLATE "C")
   FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
   WHERE pt.post_id = posts.id),
  '[]'::json)`.as('tags');
const selection = [...columns, tagsColumn] as const;
const summaryColumns = columns.filter((column): column is Exclude<typeof column, 'body'> => column !== 'body');

/**
 * The studio list's sort columns and directions (design.md §3). Only these
 * fixed keys reach the SQL: the request's text never does.
 */
const studioSortColumns: Record<Exclude<StudioPostQuery['sort'], 'date'>, string> = {
  updatedAt: 'updated_at',
  createdAt: 'created_at',
  publishedAt: 'published_at',
  title: 'title',
};
const studioOrders = { desc: { direction: 'desc', after: '<' }, asc: { direction: 'asc', after: '>' } } as const;

/**
 * The date the studio shows for a post (add-studio-date-column design.md §2): a
 * published post's publication, a draft's last update. It tests the status, not
 * whether published_at is set: an unpublished draft keeps its published_at. Never
 * null, as a published post always has a published_at (posts_published_has_date).
 */
const studioDate = sql<Date>`CASE WHEN posts.status = 'published' THEN posts.published_at ELSE posts.updated_at END`;

/** The SQL a sort orders by: a column, or for `date` the studio date. */
function sortExpression(sort: StudioPostQuery['sort']) {
  return sort === 'date' ? studioDate : sql.ref(`posts.${studioSortColumns[sort]}`);
}

/**
 * Titles sort in Ukrainian alphabetical order (design.md §2): Cyrillic before
 * Latin, `г` before `ґ`, case only breaking ties. ICU's data is the same on
 * every host, unlike the database's libc locale.
 */
const titleCollation = sql.raw('"uk-x-icu"');

/**
 * The sort value for the cursor: the title itself, or a time as text with all
 * six fractional digits.
 */
function sortValueText(sort: StudioPostQuery['sort']) {
  const ref = sortExpression(sort);
  if (sort === 'title') return sql<string | null>`${ref}`.as('sort_value');
  // Null for a post never published, when sorting by published_at.
  return sql<string | null>`to_char(${ref} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as('sort_value');
}

type Row = Pick<Selectable<PostsTable>, (typeof columns)[number]> & { tags: TagRef[] };

function toPost(row: Row): Post {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    body: row.body,
    status: row.status,
    publishedAt: row.published_at?.toISOString() ?? null,
    tags: row.tags,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toSummary(row: Omit<Row, 'body'>): StudioPostSummary {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: row.status,
    publishedAt: row.published_at?.toISOString() ?? null,
    tags: row.tags,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/**
 * The slug clash comes from the database's unique constraint, not from a
 * lookup first: two requests could both see a slug free and then both write.
 */
function isSlugTaken(error: unknown): boolean {
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === '23505' && constraint === 'posts_slug_key';
}

/** Longest post slug (`posts_slug_format`). */
const maxSlugLength = 100;
/** Room kept for a number: "-" and up to four digits (add-studio-post-editor design.md §9). */
const suffixRoom = 5;
/** How often a create without a slug chooses again after losing a race for one. */
const maxSlugAttempts = 5;

/**
 * The slug of a create without one (specs/posts "Generated slugs"): the title's, or the
 * London date of the request when the title gives none, then the lowest free number
 * among the slugs already taken. The base is cut before a number is added, so the
 * result stays within 100 characters, and a hyphen the cut leaves is dropped.
 */
async function freeSlug(db: Kysely<Database>, title: string | null): Promise<string> {
  const base = slugify(title ?? '') || dateSlug(new Date());
  // A slug has single hyphens, so a cut leaves at most one at the end.
  const head = base.slice(0, maxSlugLength - suffixRoom);
  const cut = head.endsWith('-') ? head.slice(0, -1) : head;
  // The base holds only a-z, 0-9 and hyphens, so LIKE has nothing to escape.
  const rows = await db
    .selectFrom('posts')
    .select('slug')
    .where((eb) => eb.or([eb('slug', '=', base), eb('slug', 'like', `${cut}-%`)]))
    .execute();
  const taken = new Set(rows.map((row) => row.slug));
  if (!taken.has(base)) return base;
  let number = 2;
  while (taken.has(`${cut}-${String(number)}`)) number++;
  return `${cut}-${String(number)}`;
}

type Locked<T> = { found: true; value: T } | { found: false };

/**
 * Runs `work` in a transaction that holds the post's row lock (design.md §2).
 * A second request for the same post waits here, then sees what the first one
 * committed, so a check ("is it published?") and the write that depends on it
 * can't be separated by another request. An id that can't be a post, or no
 * row, is `found: false` and `work` never runs.
 *
 * Writes inside `work` use `statement_timestamp()`, not `now()`. `now()` is
 * when the transaction started, before the lock wait, so a request that
 * waited behind a later writer would write an earlier time than that writer.
 */
async function withLockedPost<T>(
  db: Kysely<Database>,
  id: string,
  work: (trx: Transaction<Database>, current: { status: PostStatus; slug: string }) => Promise<T>,
): Promise<Locked<T>> {
  if (!postId.test(id)) return { found: false };
  const attempt = () =>
    db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom('posts')
        .select(['status', 'slug'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) return { found: false } as const;
      return { found: true, value: await work(trx, current) } as const;
    });
  try {
    return await attempt();
  } catch (error) {
    // Two posts swapping slugs can each wait for the other's slug; Postgres then
    // stops one transaction (40P01) and rolls it back. `work` only touches the
    // database, so running it again is safe, and once the other transaction has
    // finished the retry gets the ordinary answer (for a swap, the slug clash).
    if ((error as { code?: unknown }).code !== '40P01') throw error;
    return attempt();
  }
}

/** One post with its tags, read on the given connection or transaction. */
async function readPost(conn: Kysely<Database>, id: string): Promise<Post> {
  const row = await conn.selectFrom('posts').select(selection).where('id', '=', id).executeTakeFirstOrThrow();
  return toPost(row);
}

// Anything else can't be a post or tag slug, so it finds nothing without a query. Postgres
// would reject a NUL (22021), which would become a 500.
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The exact publication time as text, all six fractional digits kept: a cursor
 * built from a JavaScript Date (milliseconds) would skip posts at page edges.
 */
const publishedAtText = sql<string>`to_char(posts.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as('published_at_text');

/** The ids of the posts carrying the tag with this slug, for `posts.id IN (...)`. */
function postIdsWithTag(db: Kysely<Database>, tagSlug: string) {
  return db
    .selectFrom('post_tags')
    .innerJoin('tags', 'tags.id', 'post_tags.tag_id')
    .where('tags.slug', '=', tagSlug)
    .select('post_tags.post_id');
}

/**
 * One page of published posts, newest first, `id` breaking ties (design.md §3).
 * Reads one row more than the page holds: it is never returned, it only says
 * whether a next page exists.
 */
async function readPublishedPage(
  db: Kysely<Database>,
  page: PageRequest,
  tagSlug?: string,
): Promise<Page<PublishedPostSummary>> {
  const { after } = page;
  let query = db
    .selectFrom('posts')
    .select(['posts.id', 'posts.slug', 'posts.title', 'posts.published_at', publishedAtText, tagsColumn])
    .where('posts.status', '=', 'published');
  if (tagSlug !== undefined) query = query.where('posts.id', 'in', postIdsWithTag(db, tagSlug));
  if (after) {
    query = query.where(
      sql<boolean>`(posts.published_at, posts.id) < (${after.value}::timestamptz, ${after.id}::uuid)`,
    );
  }
  const rows = await query
    .orderBy('posts.published_at', 'desc')
    .orderBy('posts.id', 'desc')
    .limit(page.limit + 1)
    .execute();
  const items = rows.slice(0, page.limit);
  const last = items.at(-1);
  return {
    items: items.map((row): PublishedPostSummary => {
      // The database requires a date on every published post.
      if (!row.published_at) throw new Error('a published post has no published_at');
      return { slug: row.slug, title: row.title, publishedAt: row.published_at.toISOString(), tags: row.tags };
    }),
    next: rows.length > page.limit && last ? { value: last.published_at_text, id: last.id } : null,
  };
}

/**
 * Text as the studio search compares it (design.md §2): one apostrophe, case
 * folded, NFC. Then stress marks (U+0301 acute, U+0300 grave) are dropped.
 * After NFC they remain only where no letter-plus-mark character exists, such
 * as a Cyrillic stressed vowel; é, à and ѐ are already single characters and
 * keep their marks.
 */
function fold(text: RawBuilder<string>): RawBuilder<string> {
  const folded = sql<string>`normalize(casefold(translate(${text}, '’ʼ', '''''') COLLATE pg_unicode_fast), NFC)`;
  return sql<string>`translate(${folded}, U&'\\0301\\0300', '')`;
}

/**
 * The studio search (design.md §3): every word appears in the post's title or
 * body. Title and body form one document per post, joined by a newline, which
 * no word contains. Each word is a bound parameter; none becomes a pattern.
 *
 * The document is built in a subquery behind `OFFSET 0`. Without the fence
 * Postgres flattens the subquery and copies the document's expression into
 * every word's condition, building it once per word. As a condition, not a
 * join, it leaves the query builder's tables as they are.
 */
function matchesWords(words: string[]) {
  const document = sql<string>`coalesce(posts.title, '') || E'\n' || posts.body`;
  // A word of stress marks only folds to '', which strpos finds in every text.
  // NULLIF turns it into NULL, and a NULL condition matches no post.
  const conditions = words.map((word) => sql<boolean>`strpos(search.doc, NULLIF(${fold(sql.val(word))}, '')) > 0`);
  const and = sql` AND `;
  return sql<boolean>`EXISTS (SELECT FROM (SELECT ${fold(document)} AS doc OFFSET 0) AS search WHERE ${sql.join(conditions, and)})`;
}

/** Thrown inside the transaction to roll it back: a new tag's name belongs to a tag with another slug. */
class TagNameTaken extends Error {}

/** Posts in Postgres (design.md §6). Writes of an existing post hold its row lock. */
export function createPostgresPostStore(db: Kysely<Database>): PostStore {
  return {
    async listStudioPosts(query) {
      // No body: up to 100 000 characters per post that the list doesn't show.
      // id breaks ties, so every post has one place in the order. One row more
      // than the page says whether a next page exists (design.md §3).
      const { sort } = query;
      const { direction, after: comparison } = studioOrders[query.order];
      let select = db.selectFrom('posts').select([...summaryColumns, tagsColumn, sortValueText(sort)]);
      const { after, status, tag, words } = query;
      if (status !== undefined) select = select.where('posts.status', '=', status);
      if (tag !== undefined) select = select.where('posts.id', 'in', postIdsWithTag(db, tag));
      if (words !== undefined) select = select.where(matchesWords(words));
      // Only publishedAt and title sorts can meet null (a post never published, an
      // untitled one); those come after the others in both orders, so the cursor
      // condition has two cases. The date sort's value is never null.
      const ref = sortExpression(sort);
      // Untitled posts, like posts never published, come last in both orders.
      const nullable = sort === 'publishedAt' || sort === 'title';
      const orderValue = sort === 'title' ? sql`${ref} COLLATE ${titleCollation}` : ref;
      const cmp = sql.raw(comparison);
      if (after?.value != null) {
        // A title compares in the same collation it sorts in, on both sides, or the
        // cursor would skip or repeat posts where the orders differ (design.md §2).
        const afterValue =
          sort === 'title' ? sql`${after.value}::text COLLATE ${titleCollation}` : sql`${after.value}::timestamptz`;
        const afterDated = sql<boolean>`(${orderValue}, posts.id) ${cmp} (${afterValue}, ${after.id}::uuid)`;
        select = select.where(nullable ? sql<boolean>`(${ref} IS NULL OR ${afterDated})` : afterDated);
      } else if (after) {
        select = select.where(sql<boolean>`(${ref} IS NULL AND posts.id ${cmp} ${after.id}::uuid)`);
      }
      const rows = await select
        .$if(nullable, (q) => q.orderBy(sql`${ref} IS NULL`))
        .orderBy(orderValue, direction)
        .orderBy('id', direction)
        .limit(query.limit + 1)
        .execute();
      const items = rows.slice(0, query.limit);
      const last = items.at(-1);
      return {
        items: items.map(toSummary),
        next: rows.length > query.limit && last ? { value: last.sort_value, id: last.id } : null,
      };
    },

    async countStudioPosts({ tag, words }) {
      // The same tag and word conditions as the list, so a count matches what it lists.
      let select = db.selectFrom('posts');
      if (tag !== undefined) select = select.where('posts.id', 'in', postIdsWithTag(db, tag));
      if (words !== undefined) select = select.where(matchesWords(words));
      const rows = await select
        .select(['posts.status', sql<string>`count(*)`.as('count')])
        .groupBy('posts.status')
        .execute();
      // A status no post has has no row. pg returns a bigint count as a string.
      const counts = { draft: 0, published: 0 };
      for (const row of rows) counts[row.status] = Number(row.count);
      return counts;
    },

    async get(id) {
      if (!postId.test(id)) return undefined;
      const row = await db.selectFrom('posts').select(selection).where('id', '=', id).executeTakeFirst();
      return row && toPost(row);
    },

    async create(input) {
      // A generated slug can be taken between choosing it and inserting it (another
      // create chose it too): choose again. A sent slug is the client's, so it isn't.
      const attempts = input.slug === undefined ? maxSlugAttempts : 1;
      for (let attempt = 1; ; attempt++) {
        try {
          const row = await db
            .insertInto('posts')
            .values({ title: input.title, slug: input.slug ?? (await freeSlug(db, input.title)), body: input.body })
            .returning(selection)
            .executeTakeFirstOrThrow();
          return { ok: true, post: toPost(row) };
        } catch (error) {
          if (!isSlugTaken(error)) throw error;
          if (attempt >= attempts) return { ok: false, reason: 'slug_taken' };
        }
      }
    },

    async update(id, changes) {
      try {
        const locked = await withLockedPost(db, id, async (trx, current) => {
          // Checked under the lock, so a publication that was in progress has committed.
          if (current.status === 'published' && changes.slug !== undefined && changes.slug !== current.slug) {
            return 'slug_frozen' as const;
          }
          await trx
            .updateTable('posts')
            .set({
              // Field by field, so nothing else (id, status, created_at) can change.
              ...(changes.title !== undefined && { title: changes.title }),
              ...(changes.slug !== undefined && { slug: changes.slug }),
              ...(changes.body !== undefined && { body: changes.body }),
              updated_at: sql<Date>`statement_timestamp()`,
            })
            .where('id', '=', id)
            .execute();
          return readPost(trx, id);
        });
        if (!locked.found) return { ok: false, reason: 'not_found' };
        return locked.value === 'slug_frozen' ? { ok: false, reason: 'slug_frozen' } : { ok: true, post: locked.value };
      } catch (error) {
        if (isSlugTaken(error)) return { ok: false, reason: 'slug_taken' };
        throw error;
      }
    },

    async publish(id) {
      const locked = await withLockedPost(db, id, async (trx, current) => {
        if (current.status === 'draft') {
          // The first publication sets the date; a later one keeps it.
          await trx
            .updateTable('posts')
            .set({
              status: 'published',
              published_at: sql<Date>`COALESCE(published_at, statement_timestamp())`,
              updated_at: sql<Date>`statement_timestamp()`,
            })
            .where('id', '=', id)
            .execute();
        }
        return readPost(trx, id);
      });
      return locked.found ? locked.value : undefined;
    },

    async setTags(id, tags) {
      try {
        const locked = await withLockedPost(db, id, async (trx) => {
          let wantedIds: string[] = [];
          if (tags.length > 0) {
            // A tag another request is creating makes this insert wait, then do nothing. Every
            // request inserts in slug order, so two of them can't each wait for a tag the other
            // has already inserted (a deadlock Postgres would end with an error). The conflict
            // has no target: a tag exists under both unique indexes (slug and lower(name)), and
            // naming only the slug would let the other index raise an error in a race.
            const inSlugOrder = tags.toSorted((a, b) => (a.slug < b.slug ? -1 : 1));
            await trx.insertInto('tags').values(inSlugOrder).onConflict((conflict) => conflict.doNothing()).execute();
            const rows = await trx
              .selectFrom('tags')
              .select('id')
              .where('slug', 'in', tags.map((tag) => tag.slug))
              .execute();
            // A name that exists under another slug was skipped by the insert and has no row here.
            // Counted by distinct slug, so a repeated slug isn't taken for a clash.
            if (rows.length < new Set(tags.map((tag) => tag.slug)).size) throw new TagNameTaken();
            wantedIds = rows.map((row) => row.id);
          }
          const current = await trx.selectFrom('post_tags').select('tag_id').where('post_id', '=', id).execute();
          const currentIds = new Set(current.map((row) => row.tag_id));
          const unchanged = currentIds.size === wantedIds.length && wantedIds.every((tagId) => currentIds.has(tagId));
          if (unchanged) return readPost(trx, id);
          await trx
            .deleteFrom('post_tags')
            .where('post_id', '=', id)
            .$if(wantedIds.length > 0, (query) => query.where('tag_id', 'not in', wantedIds))
            .execute();
          if (wantedIds.length > 0) {
            await trx
              .insertInto('post_tags')
              .values(wantedIds.map((tagId) => ({ post_id: id, tag_id: tagId })))
              .onConflict((conflict) => conflict.doNothing())
              .execute();
          }
          await trx.updateTable('posts').set({ updated_at: sql<Date>`statement_timestamp()` }).where('id', '=', id).execute();
          return readPost(trx, id);
        });
        return locked.found ? { ok: true, post: locked.value } : { ok: false, reason: 'not_found' };
      } catch (error) {
        if (error instanceof TagNameTaken) return { ok: false, reason: 'name_taken' };
        throw error;
      }
    },

    async listPublicTags() {
      // The inner joins and the status filter leave out a tag that no published post carries.
      const rows = await db
        .selectFrom('tags')
        .innerJoin('post_tags', 'post_tags.tag_id', 'tags.id')
        .innerJoin('posts', 'posts.id', 'post_tags.post_id')
        .where('posts.status', '=', 'published')
        .select(['tags.slug', 'tags.name', sql<string>`count(*)`.as('post_count')])
        .groupBy('tags.id')
        .orderBy(sql`lower(tags.name) COLLATE "C"`)
        .execute();
      // pg returns a bigint count as a string.
      return rows.map((row) => ({ slug: row.slug, name: row.name, postCount: Number(row.post_count) }));
    },

    async listPublishedPostsWithTag(tagSlug, page) {
      if (!slugPattern.test(tagSlug)) return { items: [], next: null };
      return readPublishedPage(db, page, tagSlug);
    },

    listPublishedPosts(page) {
      return readPublishedPage(db, page);
    },

    async getPublishedPost(slug) {
      if (!slugPattern.test(slug)) return undefined;
      const row = await db
        .selectFrom('posts')
        .select(['posts.slug', 'posts.title', 'posts.body', 'posts.published_at', tagsColumn])
        .where('posts.slug', '=', slug)
        .where('posts.status', '=', 'published')
        .executeTakeFirst();
      if (!row) return undefined;
      // The database requires a date on every published post.
      if (!row.published_at) throw new Error('a published post has no published_at');
      return { slug: row.slug, title: row.title, body: row.body, publishedAt: row.published_at.toISOString(), tags: row.tags } satisfies PublishedPost;
    },

    async unpublish(id) {
      const locked = await withLockedPost(db, id, async (trx, current) => {
        // published_at stays, so publishing again doesn't make the post look new.
        if (current.status === 'published') {
          await trx
            .updateTable('posts')
            .set({ status: 'draft', updated_at: sql<Date>`statement_timestamp()` })
            .where('id', '=', id)
            .execute();
        }
      });
      return locked.found;
    },

    async remove(id) {
      if (!postId.test(id)) return false;
      const row = await db.deleteFrom('posts').where('id', '=', id).returning('id').executeTakeFirst();
      return row !== undefined;
    },
  };
}
