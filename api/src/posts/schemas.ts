import { Type } from 'typebox';

// Field rules from specs/posts "Post field rules". `pattern` messages are
// replaced with readable ones in problem.ts. TypeBox output is plain JSON
// Schema, so Fastify's Ajv (with our options in app.ts) still validates it.
const Title = Type.String({ minLength: 1, maxLength: 200, pattern: '\\S' });
const Slug = Type.String({ minLength: 1, maxLength: 100, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' });
const Body = Type.String({ maxLength: 100_000 });

/** POST /posts body. Unknown fields are rejected, not stripped (design.md §2). */
export const NewPostBody = Type.Object(
  { title: Title, slug: Slug, body: Body },
  { additionalProperties: false },
);

/** PATCH /posts/{id} body: any non-empty subset of the create fields. */
export const PostChangesBody = Type.Partial(NewPostBody, {
  // An empty change is almost certainly a client bug.
  minProperties: 1,
  additionalProperties: false,
});

// Ids are opaque: any string is accepted, and an unknown one is a 404.
export const IdParams = Type.Object({ id: Type.String() }, { additionalProperties: false });

/**
 * The post representation. As a response schema it decides which fields
 * leave the server: anything not listed here is dropped by the serializer.
 * No `const` on `status`: the serializer would write it whatever the
 * handler returned.
 */
export const PostResponse = Type.Object(
  {
    id: Type.String(),
    title: Type.String(),
    slug: Type.String(),
    body: Type.String(),
    status: Type.String(),
    createdAt: Type.String(),
    updatedAt: Type.String(),
  },
  { additionalProperties: false },
);

export const PostListResponse = Type.Object(
  { items: Type.Array(PostResponse) },
  { additionalProperties: false },
);
