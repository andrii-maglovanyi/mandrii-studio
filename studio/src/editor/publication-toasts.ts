import type { Problems } from './prepare-save.ts';

/**
 * A toast's kind and text, and for the signed-out toast its link and a mark that says so
 * (add-owner-login design.md §11): code asks for the mark, never whether a toast has a link.
 */
export type ToastMessage = { type: 'success' | 'error' | 'info'; title: string; link?: { href: string; label: string }; signedOut?: true };

/** The one toast for any action the API refused because the session has ended. It stays until dismissed. */
export const signedOutToast: ToastMessage = {
  type: 'error',
  title: "You're signed out. Sign in, then try again.",
  link: { href: '/sign-in', label: 'Sign in' },
  signedOut: true,
};

/** The fields in the order the owner meets them. */
const fieldOrder = ['title', 'body', 'slug', 'tags'] as const;

/** How the owner names a field in a sentence. */
const fieldNames: Record<keyof Problems, string> = { title: 'the title', body: 'the body', slug: 'the slug', tags: 'the tags' };

/** `a`, `a and b`, `a, b and c`. */
function listed(items: readonly string[]): string {
  return items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

/**
 * A save that failed before Publish or Unpublish, in one toast that starts with what wasn't
 * done (improve-studio-editor-usability design.md §4): which fields to fix, or why it failed.
 * A post gone keeps its own message.
 */
export function publicationFailureToasts(kind: 'publish' | 'unpublish', problems: Problems, toasts: readonly ToastMessage[]): ToastMessage[] {
  if (toasts.some((toast) => toast.type === 'info')) return [...toasts];
  // Signed out: that toast alone; signing in again is the one thing to do (design.md §11).
  if (toasts.some((toast) => toast.signedOut === true)) return toasts.filter((toast) => toast.signedOut === true);
  const outcome = kind === 'publish' ? 'Not published' : 'Still published';
  const fields = fieldOrder.filter((field) => problems[field] !== undefined).map((field) => fieldNames[field]);
  if (fields.length > 0) return [{ type: 'error', title: `${outcome}: fix ${listed(fields)}, then ${kind}.` }];
  return toasts.map((toast) => ({ ...toast, title: `${outcome}: ${toast.title.charAt(0).toLowerCase()}${toast.title.slice(1)}` }));
}
