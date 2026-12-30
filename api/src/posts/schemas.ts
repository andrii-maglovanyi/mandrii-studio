import { Type } from 'typebox';
import { noNul, visibleNoNul } from '../text-patterns.js';

// Field rules from specs/posts "Post field rules". TypeBox output is plain
// JSON Schema, so Fastify's Ajv (with our options in app.ts) still validates
// it. No field may hold NUL (see text-patterns.ts).
// A title is optional: null (or, on create, leaving it out) means the post has
// none (design.md §1-2). One schema with a type array, not anyOf: string
// keywords don't apply to null, and Ajv reports one error for a bad title
// instead of one per branch. No minLength: visibleNoNul already needs a
// visible character, so "" gets one error, not two.
const Title = Type.Unsafe<string | null>({ type: ['string', 'null'], maxLength: 200, pattern: visibleNoNul });
// The slug's character set already excludes NUL.
/** Post and tag slugs: lowercase letters, digits and single hyphens. */
export const slugPattern = '^[a-z0-9]+(?:-[a-z0-9]+)*$';
const slugRule = { minLength: 1, maxLength: 100, pattern: slugPattern };
const Slug = Type.String(slugRule);
const Body = Type.String({ maxLength: 100_000, pattern: noNul });

/** POST /posts body. Unknown fields are rejected, not stripped (design.md §2). */
export const NewPostBody = Type.Object(
  {
    title: Type.Optional(Title),
    slug: Type.Optional(
      Type.String({
        ...slugRule,
        description:
          'Left out, the API makes it from the title, or from the London date of the request (`30-december-2026`) when the title gives none, adding `-2`, `-3`, … when it is taken. A sent slug gets 409 when taken.',
      }),
    ),
    body: Body,
  },
  { additionalProperties: false },
);

/**
 * PUT /posts/{id}/tags body. The schema bounds the shape and the raw size;
 * what depends on normalising a name (its length in code points, an empty
 * slug, the limit of 5) is checked in the route (design.md §4).
 */
export const TagsBody = Type.Object(
  {
    tags: Type.Array(Type.String({ maxLength: 200, pattern: noNul }), { maxItems: 20 }),
  },
  { additionalProperties: false },
);

/** PATCH /posts/{id} body: any non-empty subset of the create fields. */
export const PostChangesBody = Type.Partial(Type.Object({ title: Title, slug: Slug, body: Body }), {
  // An empty change is almost certainly a client bug.
  minProperties: 1,
  additionalProperties: false,
});

// Ids are opaque: any string is accepted, and an unknown one is a 404.
export const IdParams = Type.Object({ id: Type.String() }, { additionalProperties: false });

/**
 * A time the API sends, such as `2026-12-27T08:09:00.000Z` (the stores use
 * `toISOString()`). Mostly `format` only documents it: the serializer writes
 * the string as given. Inside `anyOf` (the owner post's nullable
 * `publishedAt`) the serializer checks it to pick a branch, so a store that
 * sent another date form would get a 500 there.
 */
const Timestamp = Type.String({ format: 'date-time' });

/** A tag as a post carries it. One object, so the document names it once (openapi/components.ts). */
export const TagRefResponse = Type.Object({ slug: Type.String(), name: Type.String() }, { additionalProperties: false });

/**
 * The post representation. As a response schema it decides which fields
 * leave the server: anything not listed here is dropped by the serializer.
 * `status` lists its two values for the contract, as a plain `enum`: the
 * serializer writes the value as given and doesn't check it (the database
 * does). Not `const`, and not a union of literals (which compiles to `anyOf`
 * of `const`): the serializer would write the constant whatever the handler
 * returned.
 */
/** A post's title as the API sends it: null for a post without one, never left out. */
const TitleResponse = Type.Unsafe<string | null>({ type: ['string', 'null'] });

const ownerPostFields = {
  id: Type.String(),
  title: TitleResponse,
  slug: Type.String(),
  status: Type.Enum(['draft', 'published']),
  publishedAt: Type.Union([Timestamp, Type.Null()]),
  tags: Type.Array(TagRefResponse),
  createdAt: Timestamp,
  updatedAt: Timestamp,
};

export const PostResponse = Type.Object({ ...ownerPostFields, body: Type.String() }, { additionalProperties: false });

/**
 * A post in the owner's list: every field but `body` (design.md §2). Built
 * from the same field objects as PostResponse, so `tags` keeps its reference
 * to the Tag component.
 */
export const StudioPostSummaryResponse = Type.Object(ownerPostFields, { additionalProperties: false });

/** A page of the owner's list. `nextCursor` is null on the last page. */
export const StudioPostPageResponse = Type.Object(
  { items: Type.Array(StudioPostSummaryResponse), nextCursor: Type.Union([Type.String(), Type.Null()]) },
  { additionalProperties: false },
);

export const TagListResponse = Type.Object(
  {
    items: Type.Array(
      Type.Object(
        { slug: Type.String(), name: Type.String(), postCount: Type.Integer() },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false },
);

export const TagParams = Type.Object({ slug: Type.String() }, { additionalProperties: false });

const publishedPostFields = {
  slug: Type.String(),
  title: TitleResponse,
  publishedAt: Timestamp,
  tags: Type.Array(TagRefResponse),
};

/** A published post in a public list: no body, no ids. */
export const PublishedPostSummaryResponse = Type.Object(publishedPostFields, { additionalProperties: false });

const limitRule = { pattern: '^(?:[1-9][0-9]?|100)$' };
/** The studio search (design.md §4): a visible character, no NUL, at most 100 characters (Ajv counts code points). */
const searchRule = { maxLength: 100, pattern: visibleNoNul };
const cursorRule = { maxLength: 400, pattern: '^[A-Za-z0-9_-]+$' };
/**
 * The owner's list: a title sort's cursor carries the title, up to 200
 * characters that JSON may escape six bytes each, so it needs more room than a
 * public cursor (upgrade-studio-post-list design.md §2: 1,907 at worst).
 */
export const studioCursorMaxLength = 2048;
const studioCursorRule = { ...cursorRule, maxLength: studioCursorMaxLength };

/**
 * `limit` and `cursor` on a public list (design.md §5). Strings, because query
 * values are strings and Ajv doesn't coerce types here (app.ts). The pattern
 * alone bounds `limit` to 1-100 with no leading zero. A parameter sent twice
 * arrives as an array and fails `type`; an unknown one fails
 * `additionalProperties`.
 */
export const PageQuery = Type.Object(
  { limit: Type.Optional(Type.String(limitRule)), cursor: Type.Optional(Type.String(cursorRule)) },
  { additionalProperties: false },
);

const StudioTagFilter = Type.Optional(
  Type.String({ ...slugRule, description: 'Only posts with the tag that has this slug. Default: any tags.' }),
);
const StudioSearch = Type.Optional(
  Type.String({
    ...searchRule,
    description:
      'Words to find in the title or body, 1 to 100 characters. Every word must appear, as part of a word or a whole one, ignoring case and stress marks. Default: no search.',
  }),
);

/**
 * The owner's list query (design.md §1). The same rules as PageQuery, in new
 * objects with their own descriptions, so the public lists' contract doesn't
 * change. Defaults are code constants in the route, not schema `default`s,
 * which Ajv would write into the query.
 */
export const StudioPostQuery = Type.Object(
  {
    limit: Type.Optional(Type.String({ ...limitRule, description: 'Posts per page, 1 to 100. Default 20.' })),
    cursor: Type.Optional(
      Type.String({ ...studioCursorRule, description: 'The `nextCursor` of the previous page, with the same filters and sort.' }),
    ),
    status: Type.Optional(Type.Enum(['draft', 'published'], { description: 'Only posts with this status. Default: every status.' })),
    tag: StudioTagFilter,
    q: StudioSearch,
    sort: Type.Optional(
      Type.Enum(['date', 'updatedAt', 'createdAt', 'publishedAt', 'title'], {
        description:
          'What to sort by: `date` (the studio date: a published post by publishedAt, a draft by updatedAt, in one order), another time, or the title in Ukrainian alphabetical order (Cyrillic before Latin). Posts never published come last by publishedAt, untitled posts last by title. Default date.',
      }),
    ),
    order: Type.Optional(Type.Enum(['desc', 'asc'], { description: 'Newest (desc) or oldest (asc) first. Default desc.' })),
  },
  { additionalProperties: false },
);

/** GET /studio/posts/counts: how many posts have each status (design.md §6). */
export const StudioPostCountsResponse = Type.Object(
  { draft: Type.Integer(), published: Type.Integer() },
  { additionalProperties: false },
);

/** GET /studio/posts/counts query: the list's `tag` and `q`, with the same rules. */
export const StudioPostCountsQuery = Type.Object({ tag: StudioTagFilter, q: StudioSearch }, { additionalProperties: false });

/** A page of a public list. `nextCursor` is null on the last page. */
export const PublishedPostPageResponse = Type.Object(
  { items: Type.Array(PublishedPostSummaryResponse), nextCursor: Type.Union([Type.String(), Type.Null()]) },
  { additionalProperties: false },
);

/** GET /posts/{slug}: the summary plus the body. No id, status or other times. */
export const PublicPostResponse = Type.Object(
  { ...publishedPostFields, body: Type.String() },
  { additionalProperties: false },
);

export const SlugParams = Type.Object({ slug: Type.String() }, { additionalProperties: false });
