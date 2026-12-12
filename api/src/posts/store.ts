import { randomUUID } from 'node:crypto';

export interface Post {
  id: string;
  title: string;
  slug: string;
  body: string;
  status: 'draft';
  createdAt: string;
  updatedAt: string;
}

export interface NewPost {
  title: string;
  slug: string;
  body: string;
}

export type CreateResult = { ok: true; post: Post } | { ok: false; reason: 'slug_taken' };

/** Storage boundary for posts. A database implementation replaces the in-memory one. */
export interface PostStore {
  /** All posts, oldest first. */
  list(): Promise<Post[]>;
  get(id: string): Promise<Post | undefined>;
  /** Resolves false when no post has that id. */
  remove(id: string): Promise<boolean>;
  create(input: NewPost): Promise<CreateResult>;
}

export interface InMemoryPostStoreOptions {
  now?: () => Date;
  newId?: () => string;
}

export function createInMemoryPostStore(options: InMemoryPostStoreOptions = {}): PostStore {
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? randomUUID;
  const posts = new Map<string, Post>();

  return {
    list() {
      // Map keeps insertion order, which is creation order.
      return Promise.resolve([...posts.values()].map((post) => ({ ...post })));
    },

    get(id) {
      const post = posts.get(id);
      return Promise.resolve(post && { ...post });
    },

    remove(id) {
      return Promise.resolve(posts.delete(id));
    },

    create(input) {
      // Slugs are lowercase by rule, so an exact match is enough.
      if ([...posts.values()].some((post) => post.slug === input.slug)) {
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
