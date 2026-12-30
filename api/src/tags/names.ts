import { normalizeTagName, slugify } from '@mandrii/slug';

/** Longest tag name, in Unicode code points: the same unit as the `tags_name_format` check. */
const maxNameLength = 50;
export type ParsedTagName = { ok: true; name: string; slug: string } | { ok: false; message: string };

/** Normalises a name and checks the rules a name needs before it can be stored. */
export function parseTagName(raw: string): ParsedTagName {
  const name = normalizeTagName(raw);
  if (Array.from(name).length > maxNameLength) {
    return { ok: false, message: `must be at most ${String(maxNameLength)} characters` };
  }
  const slug = slugify(name);
  if (slug === '') return { ok: false, message: 'must contain at least one ASCII letter or digit' };
  return { ok: true, name, slug };
}
