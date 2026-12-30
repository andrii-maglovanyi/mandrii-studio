/**
 * Slugs shared by the API and the studio (add-studio-post-editor design.md §9), so the
 * slug the studio shows while the owner types is the one the API stores.
 */

/** Longest slug, as in the `tags_slug_format` and `posts_slug_format` checks. */
const maxSlugLength = 100;

/** Trims the name and turns each run of whitespace inside it into one space. */
export function normalizeTagName(name: string): string {
  return name.replaceAll(/\s+/gu, ' ').trim();
}

/**
 * The slug a name or title stands for: without accents, lowercase, every run of
 * characters other than a-z and 0-9 as one hyphen. Cut first, trimmed after, so the
 * cut can't leave a trailing hyphen. Empty when the text has no ASCII letter or digit.
 */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .slice(0, maxSlugLength)
    .split('-')
    .filter(Boolean)
    .join('-');
}

/** The studio's dates are London dates, as in the list ("Dates read relative, in London time"). */
const londonDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' });

/** The `Europe/London` day of `date` as a slug: `30-december-2026`. */
export function dateSlug(date: Date): string {
  return slugify(londonDay.format(date));
}
