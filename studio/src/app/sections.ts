import { FileText, type LucideIcon } from 'lucide-react';

export interface Section {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Whether an address belongs to the section, its own page included. */
  matches: (pathname: string) => boolean;
}

/**
 * The studio's sections, in the order the rail lists them (and, later, the phone's
 * bottom bar). A new section is one entry here. Posts is the only one so far: the list
 * and its editor (/posts/new, /posts/{id}).
 */
export const sections: readonly Section[] = [
  { href: '/', label: 'Posts', icon: FileText, matches: (pathname) => pathname === '/' || pathname.startsWith('/posts/') },
];

/**
 * How the rail marks a section (add-studio-post-editor design.md §12): `page` on its own
 * page, `true` elsewhere in it, as on an editor page, and nothing outside it (a 404).
 */
export function sectionCurrent(section: Section, pathname: string): 'page' | 'true' | undefined {
  if (pathname === section.href) return 'page';
  return section.matches(pathname) ? 'true' : undefined;
}
