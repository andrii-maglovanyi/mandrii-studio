// Renders the mockups to PNG: node shoot.mjs <this folder>, run from studio/ (its Playwright).
import { chromium } from '@playwright/test';

const dir = process.argv[2];
const shots = [
  ['headers-light', 'view=headers&scheme=light', 1280, 680],
  ['phone-rename-light', 'view=phone-rename&scheme=light', 375, 420],
  ['phone-rename-sheet-light', 'view=phone-rename-sheet&scheme=light', 375, 760],
  ['phone-status-light', 'view=phone-status&scheme=light', 375, 420],
  ['phone-status-published-dark', 'view=phone-status-published&scheme=dark', 375, 420],
  ['phone-header-light', 'view=phone-header&scheme=light', 375, 420],
  ['phone-saved-light', 'view=phone-saved&scheme=light', 375, 420],
  ['phone-busy-light', 'view=phone-busy&scheme=light', 375, 420],
  ['phone-320-light', 'view=phone-status&scheme=light', 320, 420],
  ['phone-zoom-light', 'view=phone-zoom&scheme=light', 375, 560],
  ['precheck-light', 'view=precheck&scheme=light', 1280, 560],
  ['not-published-light', 'view=not-published&scheme=light', 1280, 560],
];
const browser = await chromium.launch();
for (const [name, query, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`file://${dir}/usability.html?${query}`);
  await page.screenshot({ path: `${dir}/${name}.png` });
  await page.close();
}
await browser.close();
