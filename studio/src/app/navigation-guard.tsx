'use client';

import Link from 'next/link';
import { createContext, use, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';

/** What a page that may block leaving registers: asked with the address about to open. */
export type LeaveCheck = (href: string, from: HTMLElement | null) => boolean;

interface NavigationGuardValue {
  /** Registers the page's check, or null to remove it; the editor is the only page that has one. */
  setCheck: (check: LeaveCheck | null) => void;
  check: { current: LeaveCheck | null };
}

const NavigationGuardContext = createContext<NavigationGuardValue | null>(null);

/**
 * Lets a page stop the studio's own links while it has unsaved changes (add-studio-post-editor
 * design.md §7). The links ask through Next's `onNavigate`, which runs only for a navigation
 * Next makes itself: not for a modifier click, another target, an outside address or a
 * download, which go as they always do.
 */
export function NavigationGuardProvider({ children }: Readonly<{ children: ReactNode }>) {
  const check = useRef<LeaveCheck | null>(null);
  const [value] = useState<NavigationGuardValue>(() => ({
    setCheck: (next) => {
      check.current = next;
    },
    check,
  }));
  return <NavigationGuardContext value={value}>{children}</NavigationGuardContext>;
}

export function useNavigationGuard(): NavigationGuardValue['setCheck'] {
  const guard = use(NavigationGuardContext);
  return useMemo(() => guard?.setCheck ?? (() => undefined), [guard]);
}

/** A studio link that asks the page's check first: when the check says no, it stays put. */
export function GuardedLink({ onNavigate, onClick, href, ...props }: Readonly<ComponentProps<typeof Link> & { href: string }>) {
  const guard = use(NavigationGuardContext);
  const clicked = useRef<HTMLElement | null>(null);
  return (
    <Link
      {...props}
      href={href}
      onClick={(event) => {
        clicked.current = event.currentTarget;
        onClick?.(event);
      }}
      onNavigate={(event) => {
        onNavigate?.(event);
        if (guard?.check.current?.(href, clicked.current) === false) event.preventDefault();
      }}
    />
  );
}
