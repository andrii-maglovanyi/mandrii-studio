/** The owner's theme choice. System is the default and is kept as no cookie. */
export type ThemeChoice = 'system' | 'light' | 'dark';

/** The cookie that holds Light or Dark (add-studio-theme-toggle design.md §7). */
export const themeCookieName = 'theme';

/** A `theme` cookie's value as a choice: only `light` and `dark` count, anything else is System. */
export function parseTheme(value: string | undefined): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** The `document.cookie` string that keeps a choice: Light or Dark for a year, System deletes it. */
export function themeCookie(choice: ThemeChoice, protocol: string): string {
  // A year: Chrome caps a cookie's lifetime at 400 days (design.md §7).
  const [value, maxAge] = choice === 'system' ? ['', 0] : [choice, 31_536_000];
  const secure = protocol === 'https:' ? '; Secure' : '';
  return `${themeCookieName}=${value}; Path=/; Max-Age=${String(maxAge)}; SameSite=Lax${secure}`;
}
