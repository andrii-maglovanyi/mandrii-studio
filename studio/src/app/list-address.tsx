'use client';

import { useEffect, useSyncExternalStore } from 'react';

/** Where the list keeps its address for the editor's Posts link (add-studio-post-editor design.md §12). */
const key = 'studio:list-address';

/** Remembers the list's address (path and query) in this tab each time the list shows. */
export function RememberListAddress() {
  useEffect(() => {
    sessionStorage.setItem(key, `${window.location.pathname}${window.location.search}`);
  });
  return null;
}

/**
 * The list address the editor's Posts link leads to: the last one this tab showed, if it is
 * a list address of this studio (path `/` on this origin), else `/`. What sessionStorage
 * holds is never trusted as it is: only its path and query on this origin are used.
 */
export function readListAddress(stored: string | null, origin: string): string {
  if (stored === null || !stored.startsWith('/') || stored.startsWith('//')) return '/';
  let url: URL;
  try {
    url = new URL(stored, origin);
  } catch {
    return '/';
  }
  if (url.origin !== origin || url.pathname !== '/') return '/';
  return `/${url.search}`;
}

const noChanges = () => () => undefined;

/**
 * The list's address for a link. sessionStorage is the browser's, so the server renders `/`
 * and the browser's value takes over once the page has loaded; it doesn't change while the
 * editor is open.
 */
export function useListAddress(): string {
  return useSyncExternalStore(
    noChanges,
    () => readListAddress(sessionStorage.getItem(key), window.location.origin),
    () => '/',
  );
}
