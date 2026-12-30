// Renders the mockups to PNG: node shoot.mjs <this folder>, run from studio/ (its Playwright).
import { chromium } from '@playwright/test';

const dir = process.argv[2];
const shots = [
  ['laptop-light', 'view=laptop&scheme=light', 1280, 720],
  ['laptop-dark', 'view=laptop&scheme=dark', 1280, 720],
  ['laptop-light-title', 'view=laptop&scheme=light&sort=title', 1280, 720],
  ['phone-light', 'view=phone&scheme=light', 375, 760],
  ['phone-dark', 'view=phone&scheme=dark', 375, 760],
  ['phone-sort-sheet-light', 'view=sort-sheet&scheme=light', 375, 760],
  ['phone-row-sheet-dark', 'view=row-sheet&scheme=dark', 375, 760],
  ['zoom-laptop-light', 'view=zoom-laptop&scheme=light&zoom=2', 1024, 760],
];
const browser = await chromium.launch();
for (const [name, query, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`file://${dir}/list.html?${query}`);
  await page.screenshot({ path: `${dir}/${name}.png` });
  await page.close();
}
await browser.close();
