import { randomUUID } from 'node:crypto';

export interface Post {
  id: string;
  title: string;
  slug: string;
  body: string;
  /** The API only creates drafts; a post published elsewhere reads as published. */
  status: 'draft' | 'published';
  createdAt: string;
  updatedAt: string;
}

export interface NewPost {
  title: string;
  slug: string;
  body: string;
}

export type CreateResult = { ok: true; post: Post } | { ok: false; reason: 'slug_taken' };

/** The fields a client may change; only the ones present are applied. */
export type PostChanges = Partial<NewPost>;

export type UpdateResult =
  | { ok: true; post: Post }
  | { ok: false; reason: 'not_found' | 'slug_taken' };

/** Storage boundary for posts. A database implementation replaces the in-memory one. */
export interface PostStore {
  /** All posts, oldest first. */
  list(): Promise<Post[]>;
  get(id: string): Promise<Post | undefined>;
  /** Resolves false when no post has that id. */
  remove(id: string): Promise<boolean>;
  create(input: NewPost): Promise<CreateResult>;
  update(id: string, changes: PostChanges): Promise<UpdateResult>;
}

export interface InMemoryPostStoreOptions {
  now?: () => Date;
  newId?: () => string;
}

export function createInMemoryPostStore(options: InMemoryPostStoreOptions = {}): PostStore {
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? randomUUID;
  const posts = new Map<string, Post>();

  // Slugs are lowercase by rule, so an exact match is enough. A linear scan is
  // fine for an in-memory store; a database enforces this with a unique index.
  const slugTakenByOther = (slug: string, exceptId?: string) =>
    [...posts.values()].some((post) => post.slug === slug && post.id !== exceptId);

  return {
    list() {
      // Map keeps insertion order, which is creation order.
      return Promise.resolve([...posts.values()].map((post) => ({ ...post })));
    },

    get(id) {
      const post = posts.get(id);
      return Promise.resolve(post && { ...post });
    },

    update(id, changes) {
      const existing = posts.get(id);
      if (!existing) return Promise.resolve({ ok: false, reason: 'not_found' });
      if (changes.slug !== undefined && slugTakenByOther(changes.slug, id)) {
        return Promise.resolve({ ok: false, reason: 'slug_taken' });
      }
      const updated: Post = {
        ...existing,
        // Pick fields one by one so nothing else (id, status, createdAt) can change.
        ...(changes.title !== undefined && { title: changes.title }),
        ...(changes.slug !== undefined && { slug: changes.slug }),
        ...(changes.body !== undefined && { body: changes.body }),
        updatedAt: now().toISOString(),
      };
      posts.set(id, updated);
      return Promise.resolve({ ok: true, post: { ...updated } });
    },

    remove(id) {
      return Promise.resolve(posts.delete(id));
    },

    create(input) {
      if (slugTakenByOther(input.slug)) {
        return Promise.resolve({ ok: false, reason: 'slug_taken' });
      }
      const timestamp = now().toISOString();
      const post: Post = {
        id: newId(),
        title: input.title,
        slug: input.slug,
        body: input.body,
        status: 'draft',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      posts.set(post.id, post);
      // Hand out copies so callers can't change stored posts.
      return Promise.resolve({ ok: true, post: { ...post } });
    },
  };
}
