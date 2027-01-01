'use client';

import Link from 'next/link';
import { createContext, use, useCallback, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { LeaveRequest } from './leave-request.ts';

/**
 * What a page that may block leaving registers: asked with what wants to leave (a link's
 * address, or an action such as Sign out) and the control that asked, for focus afterwards.
 * False keeps the page; the page then carries out the request itself when it lets go
 * (add-owner-login design.md §10).
 */
export type LeaveCheck = (request: LeaveRequest, from: HTMLElement | null) => boolean;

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

/**
 * Runs an action that leaves the page, such as Sign out, once the page's check lets it: at
 * once on a page without one, else when the page hands it back.
 */
export function useLeaveAction(): (run: () => void, from: HTMLElement | null) => void {
  const guard = use(NavigationGuardContext);
  return useCallback(
    (run, from) => {
      if (guard?.check.current?.({ kind: 'action', run }, from) === false) return;
      run();
    },
    [guard],
  );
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
        if (guard?.check.current?.({ kind: 'navigate', href }, clicked.current) === false) event.preventDefault();
      }}
    />
  );
}
