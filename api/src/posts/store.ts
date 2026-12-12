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

export type CreateResult = { ok: true; post: Post };

/** Storage boundary for posts. A database implementation replaces the in-memory one. */
export interface PostStore {
  /** All posts, oldest first. */
  list(): Promise<Post[]>;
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

    create(input) {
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
