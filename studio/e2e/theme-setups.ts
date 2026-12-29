import type { BrowserContext } from '@playwright/test';
import { servers } from '../playwright.config.ts';

export type Theme = 'light' | 'dark';

/**
 * The four ways a page ends up light or dark (add-studio-theme-toggle design.md §8): System
 * following each system setting, and each choice against the opposite system setting, so a
 * choice the page ignores shows up as the wrong colours.
 */
export const themeSetups: readonly { name: string; system: Theme; chosen: Theme | undefined; shows: Theme }[] = [
  { name: 'System, light system', system: 'light', chosen: undefined, shows: 'light' },
  { name: 'System, dark system', system: 'dark', chosen: undefined, shows: 'dark' },
  { name: 'Dark chosen, light system', system: 'light', chosen: 'dark', shows: 'dark' },
  { name: 'Light chosen, dark system', system: 'dark', chosen: 'light', shows: 'light' },
];

/** Sets the `theme` cookie as the Theme menu would. Cookies ignore the port, so every test server gets it. */
export async function chooseTheme(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'theme', value, url: servers.posts }]);
}
