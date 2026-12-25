import type { ColumnType, Generated } from 'kysely';

/**
 * Table types for Kysely, written by hand to match the migrations in
 * ./migrations (design.md §2). pg returns timestamptz columns as Date.
 */

/** A timestamp the database fills in, which inserts may still set. */
type DefaultedTimestamp = ColumnType<Date, Date | string | undefined, Date | string>;
type OptionalTimestamp = ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;

export type PostStatus = 'draft' | 'published';

export interface PostsTable {
  id: Generated<string>;
  slug: string;
  title: string;
  body: Generated<string>;
  status: Generated<PostStatus>;
  published_at: OptionalTimestamp;
  created_at: DefaultedTimestamp;
  updated_at: DefaultedTimestamp;
}

export interface TagsTable {
  id: Generated<string>;
  slug: string;
  name: string;
  created_at: DefaultedTimestamp;
}

export interface PostTagsTable {
  post_id: string;
  tag_id: string;
}

export interface Database {
  posts: PostsTable;
  tags: TagsTable;
  post_tags: PostTagsTable;
}
