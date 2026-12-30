import type { Post } from '@mandrii/api-client';
import { dateSlug, slugify } from '@mandrii/slug';

/** `slug` is `base`, or `base` with a number the API added (`-2`, `-3`, ...). */
function isBaseOrNumbered(slug: string, base: string): boolean {
  if (base === '') return false;
  if (slug === base) return true;
  const rest = slug.startsWith(`${base}-`) ? slug.slice(base.length + 1) : '';
  return /^[1-9]\d*$/u.test(rest);
}

/**
 * Whether a draft's slug still follows its title (add-studio-post-editor design.md §9):
 * it is the slug the title would give, or the London day the post was created (an
 * untitled post's, or one whose title gives none), either with a number the API added.
 * Then typing a new title changes the slug too. A published post's slug is frozen.
 */
export function followsTitle(post: Pick<Post, 'title' | 'slug' | 'createdAt' | 'status'>): boolean {
  if (post.status === 'published') return false;
  return isBaseOrNumbered(post.slug, slugify(post.title ?? '')) || isBaseOrNumbered(post.slug, dateSlug(new Date(post.createdAt)));
}
