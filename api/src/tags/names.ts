/** Longest tag name, in Unicode code points: the same unit as the `tags_name_format` check. */
const maxNameLength = 50;
/** Longest tag slug, as in the `tags_slug_format` check. */
const maxSlugLength = 100;

/** Trims the name and turns each run of whitespace inside it into one space. */
export function normalizeTagName(name: string): string {
  return name.replaceAll(/\s+/gu, ' ').trim();
}

/**
 * The slug a tag name stands for (design.md §4): without accents, lowercase,
 * every run of characters other than a-z and 0-9 as one hyphen. Cut first,
 * trimmed after, so the cut can't leave a trailing hyphen. Empty when the name
 * has no ASCII letter or digit.
 */
export function tagSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .slice(0, maxSlugLength)
    .split('-')
    .filter(Boolean)
    .join('-');
}

export type ParsedTagName = { ok: true; name: string; slug: string } | { ok: false; message: string };

/** Normalises a name and checks the rules a name needs before it can be stored. */
export function parseTagName(raw: string): ParsedTagName {
  const name = normalizeTagName(raw);
  if (Array.from(name).length > maxNameLength) {
    return { ok: false, message: `must be at most ${String(maxNameLength)} characters` };
  }
  const slug = tagSlug(name);
  if (slug === '') return { ok: false, message: 'must contain at least one ASCII letter or digit' };
  return { ok: true, name, slug };
}
