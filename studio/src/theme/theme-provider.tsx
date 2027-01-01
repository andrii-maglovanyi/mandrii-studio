'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { themeCookie, type ThemeChoice } from './choice.ts';

interface ThemeState {
  choice: ThemeChoice;
  choose: (next: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

/**
 * The owner's theme choice for every Account menu on the page (design.md §4). It starts
 * from the server's reading of the cookie, so the first client render matches the HTML.
 */
export function ThemeProvider({ initial, children }: Readonly<{ initial: ThemeChoice; children: ReactNode }>) {
  const [choice, setChoice] = useState(initial);
  // A refresh renders the layout again from the cookie as it is now, which another tab may
  // have changed: take the server's choice, so the button matches the page's colours. In this
  // tab, after a pick, it equals `choice` (React's "adjusting state when a prop changes").
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    setChoice(initial);
  }
  // Applies at once with no request: the attribute switches the CSS, the cookie is for the
  // next load (design.md §3). The server renders the same attribute when the layout is
  // rendered again, since it reads the updated cookie.
  const choose = (next: ThemeChoice) => {
    const root = document.documentElement;
    if (next === 'system') delete root.dataset.theme;
    else root.dataset.theme = next;
    document.cookie = themeCookie(next, location.protocol);
    setChoice(next);
  };
  return <ThemeContext value={{ choice, choose }}>{children}</ThemeContext>;
}

export function useTheme(): ThemeState {
  const state = useContext(ThemeContext);
  if (state === null) throw new Error('useTheme needs a ThemeProvider');
  return state;
}
