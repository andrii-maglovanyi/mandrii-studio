'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { ThemeChoice } from './choice.ts';

interface ThemeState {
  choice: ThemeChoice;
  choose: (next: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

/**
 * The owner's theme choice for every Theme button on the page (design.md §4). It starts
 * from the server's reading of the cookie, so the first client render matches the HTML.
 */
export function ThemeProvider({ initial, children }: Readonly<{ initial: ThemeChoice; children: ReactNode }>) {
  const [choice, setChoice] = useState(initial);
  return <ThemeContext value={{ choice, choose: setChoice }}>{children}</ThemeContext>;
}

export function useTheme(): ThemeState {
  const state = useContext(ThemeContext);
  if (state === null) throw new Error('useTheme needs a ThemeProvider');
  return state;
}
