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

/** Storage boundary for posts. The routes see only this; postgres-store.ts implements it. */
export interface PostStore {
  /** All posts, oldest first. */
  list(): Promise<Post[]>;
  get(id: string): Promise<Post | undefined>;
  /** Resolves false when no post has that id. */
  remove(id: string): Promise<boolean>;
  create(input: NewPost): Promise<CreateResult>;
  update(id: string, changes: PostChanges): Promise<UpdateResult>;
}
