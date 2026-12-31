import { normalizeTagName, slugify } from '@mandrii/slug';

/**
 * The API's field rules (specs/posts "Post field rules", specs/post-tags "Tag names"),
 * checked in the browser before a save (add-studio-post-editor design.md §4), each with
 * the studio's own message. Every limit the API applies to these fields is here, so a
 * save only meets a 400 if the API's rules change. The API stays the authority.
 */

const nulMessage = 'Remove the NUL character (U+0000).';
const maxTitle = 200;
const maxBody = 100_000;
const maxSlug = 100;
const maxTagName = 50;
const maxTags = 5;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Length in code points, the unit the API counts every field in (Ajv's maxLength, the tag rules). */
function codePoints(text: string): number {
  return Array.from(text).length;
}

/** The API's "no title" is null and it rejects "": an empty field means no title. */
export function titleValue(field: string): string | null {
  return field === '' ? null : field;
}

/** Why the title can't be saved, or null. An empty title is fine: the post has none. */
export function titleProblem(title: string): string | null {
  if (title.includes('\u0000')) return nulMessage;
  if (title === '') return null;
  if (title.trim() === '') return 'Add a visible character, or leave the title empty.';
  if (codePoints(title) > maxTitle) return `Use at most ${String(maxTitle)} characters.`;
  return null;
}

/** Why the body can't be saved, or null. */
export function bodyProblem(body: string): string | null {
  if (body.includes('\u0000')) return nulMessage;
  // Checked in UTF-16 units first: a body that short can't have too many code points.
  if (body.length > maxBody && codePoints(body) > maxBody) return 'Use at most 100 000 characters.';
  return null;
}

export function slugProblem(slug: string): string | null {
  if (slug.length > maxSlug) return `Use at most ${String(maxSlug)} characters.`;
  if (!slugPattern.test(slug)) return 'Use lowercase letters a-z, digits and single hyphens.';
  return null;
}

/** Adding one tag name to the list: the name to add, a quiet no, or why not. */
export type TagAddition =
  | { ok: true; name: string; slug: string }
  | { ok: false; reason: 'duplicate' | 'empty' }
  | { ok: false; message: string; full?: true };

/** Checks a typed name against the API's tag rules and the tags already listed. */
export function addTag(tags: readonly string[], raw: string): TagAddition {
  if (raw.includes('\u0000')) return { ok: false, message: nulMessage };
  const name = normalizeTagName(raw);
  if (name === '') return { ok: false, reason: 'empty' };
  if (codePoints(name) > maxTagName) return { ok: false, message: `Use at most ${String(maxTagName)} characters.` };
  const slug = slugify(name);
  if (slug === '') return { ok: false, message: 'Use at least one letter a-z or digit.' };
  if (tags.some((tag) => slugify(tag) === slug)) return { ok: false, reason: 'duplicate' };
  // `full`: retyping can't help, so the field clears (improve-studio-editor-usability design.md §3).
  if (tags.length >= maxTags) return { ok: false, message: `A post can have at most ${String(maxTags)} tags.`, full: true };
  return { ok: true, name, slug };
}
