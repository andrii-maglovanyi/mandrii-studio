/**
 * The editor's Server Action inputs. A Server Action is a public endpoint, so its input is
 * parsed before anything is sent (add-studio-post-editor design.md §4): only known keys,
 * strings within the API's lengths plus a margin, at most 20 tags. Anything else is null.
 */

export interface PostFieldChanges {
  title?: string | null;
  slug?: string;
  body?: string;
}

export interface SaveInput {
  id: string;
  changes: PostFieldChanges;
  /** The whole tag list, when it changed. */
  tags?: string[];
  /**
   * The first save after a new post was kept in place (add-owner-login design.md §11): no
   * refresh(), which would render the post's route under the editor; the editor opens it itself.
   */
  handoff?: true;
}

export interface CreateDraftInput {
  title: string | null;
  body: string;
  /** Only when the owner wrote one; otherwise the API makes it. */
  slug?: string;
  tags: string[];
}

/** Bounds a little above the API's, in UTF-16 units: enough for any valid value. */
const limits = { id: 100, title: 1_000, slug: 200, body: 200_000, tag: 200, tags: 20 };

type Record_ = Record<string, unknown>;

function isRecord(value: unknown): value is Record_ {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether `value` has no keys but these. */
function onlyKeys(value: Record_, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function isTags(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= limits.tags && value.every((tag) => isText(tag, limits.tag));
}

function parseChanges(value: unknown): PostFieldChanges | null {
  if (!isRecord(value) || !onlyKeys(value, ['title', 'slug', 'body'])) return null;
  const changes: PostFieldChanges = {};
  if ('title' in value) {
    if (value.title !== null && !isText(value.title, limits.title)) return null;
    changes.title = value.title;
  }
  if ('slug' in value) {
    if (!isText(value.slug, limits.slug)) return null;
    changes.slug = value.slug;
  }
  if ('body' in value) {
    if (!isText(value.body, limits.body)) return null;
    changes.body = value.body;
  }
  return changes;
}

export function parseSaveInput(value: unknown): SaveInput | null {
  if (!isRecord(value) || !onlyKeys(value, ['id', 'changes', 'tags', 'handoff'])) return null;
  if (!isText(value.id, limits.id)) return null;
  if ('handoff' in value && value.handoff !== true) return null;
  const changes = parseChanges(value.changes);
  if (changes === null) return null;
  const handoff = value.handoff === true ? { handoff: true as const } : {};
  if (!('tags' in value)) return { id: value.id, changes, ...handoff };
  return isTags(value.tags) ? { id: value.id, changes, tags: value.tags, ...handoff } : null;
}

export function parseCreateInput(value: unknown): CreateDraftInput | null {
  if (!isRecord(value) || !onlyKeys(value, ['title', 'body', 'slug', 'tags'])) return null;
  if (!('title' in value) || (value.title !== null && !isText(value.title, limits.title))) return null;
  if (!isText(value.body, limits.body) || !isTags(value.tags)) return null;
  if ('slug' in value && !isText(value.slug, limits.slug)) return null;
  return { title: value.title, body: value.body, ...('slug' in value && { slug: value.slug as string }), tags: value.tags };
}
