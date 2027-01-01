import type { ToastMessage } from './publication-toasts.ts';

// What a new post's first save leaves in sessionStorage for the post's own editor
// (add-studio-post-editor design.md §2), and how that editor reads it back.

/** Where the cursor was when a new post was first saved. */
export type Caret = { field: 'title' | 'body'; start: number; end: number };
/** What the first save leaves for the new post's editor. */
export type Pending = { toasts: ToastMessage[]; caret?: Caret; scrollY?: number };

function readCaret(value: unknown): Caret | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { field, start, end } = value as Record<string, unknown>;
  if ((field !== 'title' && field !== 'body') || !Number.isInteger(start) || !Number.isInteger(end)) return undefined;
  return { field, start: start as number, end: end as number };
}

/**
 * What the first save left for this post's editor. Anything unreadable, or left for another
 * post (the address change didn't happen), is dropped.
 */
export function readPending(text: string, postId: string | undefined): Pending {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { toasts: [] };
  }
  if (typeof parsed !== 'object' || parsed === null) return { toasts: [] };
  const { postId: leftFor, toasts, caret, scrollY } = parsed as Record<string, unknown>;
  if (leftFor !== postId || !Array.isArray(toasts)) return { toasts: [] };
  const kept = readCaret(caret);
  return {
    toasts: readToasts(toasts),
    ...(kept !== undefined && { caret: kept }),
    ...(typeof scrollY === 'number' && Number.isFinite(scrollY) && { scrollY }),
  };
}

export function readToasts(toasts: unknown[]): ToastMessage[] {
  return toasts.filter((item: unknown): item is ToastMessage => {
    if (typeof item !== 'object' || item === null) return false;
    const { type, title, ...rest } = item as Record<string, unknown>;
    // Only a type and a title: the signed-out toast's link never comes through here (add-owner-login design.md §11).
    if (Object.keys(rest).length > 0) return false;
    return (type === 'success' || type === 'error' || type === 'info') && typeof title === 'string';
  });
}
