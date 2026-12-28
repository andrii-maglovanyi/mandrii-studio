import { ContactBody } from '../contact/schemas.js';
import { HealthResponse } from '../health/routes.js';
import {
  NewPostBody,
  PostChangesBody,
  PostResponse,
  PublicPostResponse,
  PublishedPostPageResponse,
  PublishedPostSummaryResponse,
  StudioPostCountsResponse,
  StudioPostPageResponse,
  StudioPostSummaryResponse,
  TagListResponse,
  TagRefResponse,
  TagsBody,
} from '../posts/schemas.js';
import { FieldErrorResponse, ProblemResponse } from '../problem.js';

/**
 * The schemas the document names, and their component names (design.md §6).
 * The schema object itself is the key: routes keep passing these TypeBox
 * objects, which carry no `$id`, so validation, serialization and handler
 * types work from the objects alone. A spread copy is a new object and
 * loses its name; the contract tests list every expected component.
 */
const named: readonly (readonly [string, object])[] = [
  ['Tag', TagRefResponse],
  ['Post', PostResponse],
  ['StudioPostSummary', StudioPostSummaryResponse],
  ['StudioPostPage', StudioPostPageResponse],
  ['StudioPostCounts', StudioPostCountsResponse],
  ['PostSummary', PublishedPostSummaryResponse],
  ['PostPage', PublishedPostPageResponse],
  ['PublicPost', PublicPostResponse],
  ['TagList', TagListResponse],
  ['Health', HealthResponse],
  ['NewPost', NewPostBody],
  ['PostChanges', PostChangesBody],
  ['TagsUpdate', TagsBody],
  ['ContactMessage', ContactBody],
  ['FieldError', FieldErrorResponse],
  ['Problem', ProblemResponse],
];

const nameOf = new Map<object, string>(named.map(([name, schema]) => [schema, name]));

/**
 * A copy of `node` in which every named schema below it becomes a `$ref`
 * to its component. With `atRoot`, `node` itself is kept even when named.
 */
export function withComponentRefs(node: unknown, atRoot = false): unknown {
  if (Array.isArray(node)) return node.map((item) => withComponentRefs(item));
  if (node === null || typeof node !== 'object') return node;
  const name = atRoot ? undefined : nameOf.get(node);
  if (name !== undefined) return { $ref: `${name}#` };
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, withComponentRefs(value)]));
}

/** What `buildApp` adds with `addSchema`: each named schema, with `$id` and references inside. */
export function componentSchemas(): { $id: string }[] {
  return named.map(([name, schema]) => ({ ...(withComponentRefs(schema, true) as object), $id: name }));
}
