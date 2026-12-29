import { FileText, type LucideIcon } from 'lucide-react';

export interface Section {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * The studio's sections, in the order the rail lists them (and, later, the phone's
 * bottom bar). A new section is one entry here. Posts is the only one so far.
 */
export const sections: readonly Section[] = [{ href: '/', label: 'Posts', icon: FileText }];
