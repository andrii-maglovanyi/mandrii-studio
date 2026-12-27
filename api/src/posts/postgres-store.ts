import { type Kysely, type Selectable, sql } from 'kysely';
import type { Database, PostsTable } from '../db/types.js';
import type { Post, PostStore, TagRef } from './store.js';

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

/**
 * The slug clash comes from the database's unique constraint, not from a
 * lookup first: two requests could both see a slug free and then both write.
 */
function isSlugTaken(error: unknown): boolean {
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === '23505' && constraint === 'posts_slug_key';
}

/** Posts in Postgres (design.md §6). Every write is one statement. */
export function createPostgresPostStore(db: Kysely<Database>): PostStore {
  return {
    async list() {
      // id breaks ties between posts created in the same transaction.
      const rows = await db.selectFrom('posts').select(selection).orderBy('created_at').orderBy('id').execute();
      return rows.map(toPost);
    },

    async get(id) {
      if (!postId.test(id)) return undefined;
      const row = await db.selectFrom('posts').select(selection).where('id', '=', id).executeTakeFirst();
      return row && toPost(row);
    },

    async create(input) {
      try {
        const row = await db
          .insertInto('posts')
          .values({ title: input.title, slug: input.slug, body: input.body })
          .returning(selection)
          .executeTakeFirstOrThrow();
        return { ok: true, post: toPost(row) };
      } catch (error) {
        if (isSlugTaken(error)) return { ok: false, reason: 'slug_taken' };
        throw error;
      }
    },

    async update(id, changes) {
      if (!postId.test(id)) return { ok: false, reason: 'not_found' };
      try {
        const row = await db
          .updateTable('posts')
          .set({
            // Field by field, so nothing else (id, status, created_at) can change.
            ...(changes.title !== undefined && { title: changes.title }),
            ...(changes.slug !== undefined && { slug: changes.slug }),
            ...(changes.body !== undefined && { body: changes.body }),
            updated_at: sql<Date>`now()`,
          })
          .where('id', '=', id)
          .returning(selection)
          .executeTakeFirst();
        return row ? { ok: true, post: toPost(row) } : { ok: false, reason: 'not_found' };
      } catch (error) {
        if (isSlugTaken(error)) return { ok: false, reason: 'slug_taken' };
        throw error;
      }
    },

    async remove(id) {
      if (!postId.test(id)) return false;
      const row = await db.deleteFrom('posts').where('id', '=', id).returning('id').executeTakeFirst();
      return row !== undefined;
    },
  };
}
