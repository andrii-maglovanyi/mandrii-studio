// Renders the mockups to PNG: node shoot.mjs <this folder>, run from studio/ (its Playwright).
import { chromium } from '@playwright/test';

const dir = process.argv[2];
const shots = [
  ['list-light', 'view=list&scheme=light', 1280, 400],
  ['list-phone-light', 'view=list-phone&scheme=light', 375, 400],
  ['editor-light', 'view=editor&scheme=light', 1280, 800],
  ['editor-dark', 'view=editor&scheme=dark', 1280, 800],
  ['editor-published-light', 'view=editor-published&scheme=light', 1280, 800],
  ['preview-light', 'view=preview&scheme=light', 1280, 800],
  ['new-light', 'view=new&scheme=light', 1280, 800],
  ['leave-dark', 'view=leave&scheme=dark', 1280, 800],
  ['phone-light', 'view=editor-phone&scheme=light', 375, 760],
  ['phone-dark', 'view=editor-phone&scheme=dark', 375, 760],
  ['phone-details-light', 'view=details&scheme=light', 375, 760],
  ['zoom-1024-light', 'view=zoom&scheme=light', 1024, 760],
];
const browser = await chromium.launch();
for (const [name, query, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`file://${dir}/editor.html?${query}`);
  await page.screenshot({ path: `${dir}/${name}.png` });
  await page.close();
}
await browser.close();
