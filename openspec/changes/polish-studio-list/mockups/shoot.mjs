// Renders the mockups to PNG: node shoot.mjs <this folder>, run from studio/ (its Playwright).
import { chromium } from '@playwright/test';

const dir = process.argv[2];
const shots = [
  ['laptop-light', 'view=laptop&scheme=light', 1280, 760],
  ['laptop-light-dividers', 'view=laptop&scheme=light&rows=dividers', 1280, 760],
  ['laptop-dark-errors', 'view=laptop&scheme=dark&state=errors', 1280, 760],
  ['dialog-light', 'view=dialog&scheme=light', 1280, 640],
  ['dialog-dark', 'view=dialog&scheme=dark', 1280, 640],
  ['phone-light', 'view=phone&scheme=light', 375, 760],
  ['phone-dark-errors', 'view=phone&scheme=dark&state=errors', 375, 760],
  ['phone-dialog-light', 'view=phone-dialog&scheme=light', 375, 760],
  ['zoom-laptop-light', 'view=zoom-laptop&scheme=light&zoom=2', 1024, 760],
  ['zoom-phone-light', 'view=zoom-phone&scheme=light&zoom=2', 375, 760],
];
const browser = await chromium.launch();
for (const [name, query, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`file://${dir}/list.html?${query}`);
  await page.screenshot({ path: `${dir}/${name}.png` });
  await page.close();
}
await browser.close();
