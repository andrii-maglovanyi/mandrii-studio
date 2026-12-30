export interface TagRef {
  slug: string;
  name: string;
}

/** A tag as a client named it: the name to show and the slug it stands for. */
export interface NewTag {
  name: string;
  slug: string;
}

/** A tag that has published posts, with how many. */
export interface PublicTag extends TagRef {
  postCount: number;
}

/** What a visitor sees of a published post in a list: no body, no ids. */
export interface PublishedPostSummary {
  slug: string;
  /** Null for a post without a title. */
  title: string | null;
  publishedAt: string;
  tags: TagRef[];
}

/**
 * Where a page of a list ends: the last item's exact sort value (a time with
 * microseconds) and id. The value is null only in a list sorted by a time some
 * posts don't have; the public lists never hold such a post.
 */
export interface Position {
  value: string | null;
  id: string;
}

/** A position whose sort value every post in the list has. */
export interface DatedPosition extends Position {
  value: string;
}

/** Which page of a public list to read: at most `limit` items, after `after` when given. */
export interface PageRequest {
  limit: number;
  after?: DatedPosition;
}

/** A page of a public list. `next` is where the page ends, or null when nothing follows. */
export interface Page<T, P extends Position = DatedPosition> {
  items: T[];
  next: P | null;
}

/** What a visitor sees of one published post: the summary plus the body. */
export interface PublishedPost extends PublishedPostSummary {
  body: string;
}

export interface Post {
  id: string;
  /** Null for a post without a title. */
  title: string | null;
  slug: string;
  body: string;
  /** Created as a draft; `publish` and `unpublish` change it. */
  status: 'draft' | 'published';
  /** When the post was first published; kept when it is unpublished. */
  publishedAt: string | null;
  /** Sorted by lowercase name. */
  tags: TagRef[];
  createdAt: string;
  updatedAt: string;
}

/** A post in the owner's list: everything but the body. */
export type StudioPostSummary = Omit<Post, 'body'>;

/** Which page of the owner's list to read: at most `limit` posts, in the chosen order. */
export interface StudioPostQuery {
  limit: number;
  after?: Position;
  /** Only posts with this status; every status when absent. */
  status?: Post['status'];
  /** Only posts carrying the tag with this slug. */
  tag?: string;
  /** Only posts whose title or body holds every one of these words. */
  words?: string[];
  sort: 'date' | 'updatedAt' | 'createdAt' | 'publishedAt' | 'title';
  order: 'desc' | 'asc';
}

/** Which posts the owner's counts include (add-studio-search-and-counts design.md §6). */
export interface StudioPostCountsQuery {
  /** Only posts carrying the tag with this slug. */
  tag?: string;
  /** Only posts whose title or body holds every one of these words. */
  words?: string[];
}

/** How many posts have each status. */
export interface StudioPostCounts {
  draft: number;
  published: number;
}

export interface NewPost {
  /** Null for a post without a title. */
  title: string | null;
  slug: string;
  body: string;
}

/** A create: without a slug, the store makes one (specs/posts "Generated slugs"). */
export type NewPostInput = Omit<NewPost, 'slug'> & { slug?: string };

export type CreateResult = { ok: true; post: Post } | { ok: false; reason: 'slug_taken' };

/** The fields a client may change; only the ones present are applied. */
export type PostChanges = Partial<NewPost>;

export type UpdateResult =
  | { ok: true; post: Post }
  | { ok: false; reason: 'not_found' | 'slug_taken' | 'slug_frozen' };

export type SetTagsResult =
  | { ok: true; post: Post }
  // A new tag's name is already used, in another case, by a tag with a different slug.
  | { ok: false; reason: 'not_found' | 'name_taken' };

/** Storage boundary for posts. The routes see only this; postgres-store.ts implements it. */
export interface PostStore {
  /** A page of the owner's list: posts of every status, without their bodies. */
  listStudioPosts(query: StudioPostQuery): Promise<Page<StudioPostSummary, Position>>;
  /** How many posts have each status, zero for a status no post has. */
  countStudioPosts(query: StudioPostCountsQuery): Promise<StudioPostCounts>;
  get(id: string): Promise<Post | undefined>;
  /** Resolves false when no post has that id. */
  remove(id: string): Promise<boolean>;
  create(input: NewPostInput): Promise<CreateResult>;
  update(id: string, changes: PostChanges): Promise<UpdateResult>;
  /** Publishes a draft; a published post comes back unchanged. Undefined when no post has that id. */
  publish(id: string): Promise<Post | undefined>;
  /** Makes the post carry exactly these tags, creating the ones that don't exist. */
  setTags(id: string, tags: NewTag[]): Promise<SetTagsResult>;
  /** Tags with at least one published post, sorted by lowercase name. Drafts never count. */
  listPublicTags(): Promise<PublicTag[]>;
  /** A page of the published posts that carry the tag, newest first. Empty for an unknown tag or one only drafts carry. */
  listPublishedPostsWithTag(tagSlug: string, page: PageRequest): Promise<Page<PublishedPostSummary>>;
  /** A page of the published posts, newest first. Drafts never appear. */
  listPublishedPosts(page: PageRequest): Promise<Page<PublishedPostSummary>>;
  /** The published post with that slug. Undefined for an unknown slug, a draft, or a value that can't be a slug. */
  getPublishedPost(slug: string): Promise<PublishedPost | undefined>;
  /** Sets a published post back to a draft, keeping `publishedAt`. Resolves false when no post has that id. */
  unpublish(id: string): Promise<boolean>;
}
