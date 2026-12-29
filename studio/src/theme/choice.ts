/** The owner's theme choice. System is the default and is kept as no cookie. */
export type ThemeChoice = 'system' | 'light' | 'dark';

/** The cookie that holds Light or Dark (add-studio-theme-toggle design.md §7). */
export const themeCookieName = 'theme';

/** A `theme` cookie's value as a choice: only `light` and `dark` count, anything else is System. */
export function parseTheme(value: string | undefined): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system';
}
