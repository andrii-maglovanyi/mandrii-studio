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
  /** NULL for a post without a title (migration 0005). */
  title: string | null;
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

export interface ContactMessagesTable {
  id: Generated<string>;
  name: string;
  /** Stored as typed; look it up with lower(email). */
  email: string;
  message: string;
  created_at: DefaultedTimestamp;
  /** Nothing deletes messages yet; the cleanup job will use this. */
  delete_after: DefaultedTimestamp;
  /** NULL: the email notification hasn't been sent yet. */
  emailed_at: OptionalTimestamp;
  /** NULL: the Telegram notification hasn't been sent yet. */
  telegram_sent_at: OptionalTimestamp;
}

/** A timestamp every insert sets. */
type RequiredTimestamp = ColumnType<Date, Date | string, Date | string>;

/** One-time sign-in links (migration 0006); only the SHA-256 hash of the token is stored. */
export interface SignInLinksTable {
  token_hash: Buffer;
  created_at: DefaultedTimestamp;
  expires_at: RequiredTimestamp;
  /** NULL until the link is used. */
  used_at: OptionalTimestamp;
}

/** The owner's sessions (migration 0006); only the SHA-256 hash of the token is stored. */
export interface OwnerSessionsTable {
  id: Generated<string>;
  token_hash: Buffer;
  created_at: DefaultedTimestamp;
  last_used_at: DefaultedTimestamp;
  expires_at: RequiredTimestamp;
}

export interface Database {
  posts: PostsTable;
  tags: TagsTable;
  post_tags: PostTagsTable;
  contact_messages: ContactMessagesTable;
  sign_in_links: SignInLinksTable;
  owner_sessions: OwnerSessionsTable;
}
