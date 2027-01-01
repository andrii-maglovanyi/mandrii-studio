// Renders the mockups to PNG: node <this folder>/shoot.mjs <this folder, absolute>, run from studio/ (its Playwright).
import { chromium } from '@playwright/test';

const dir = process.argv[2];
const shots = [
  ['form-laptop-light', 'view=form&scheme=light', 1280, 720],
  ['form-phone-light', 'view=form&scheme=light', 375, 640],
  ['form-phone-dark', 'view=form&scheme=dark', 375, 640],
  ['sending-phone-light', 'view=sending&scheme=light', 375, 640],
  ['signing-in-phone-light', 'view=signing-in&scheme=light', 375, 640],
  ['sent-phone-light', 'view=sent&scheme=light', 375, 640],
  ['failed-phone-light', 'view=failed&scheme=light', 375, 640],
  ['signed-out-phone-light', 'view=signed-out&scheme=light', 375, 640],
  ['ended-phone-light', 'view=ended&scheme=light', 375, 640],
  ['link-phone-light', 'view=link&scheme=light', 375, 640],
  ['link-expired-phone-dark', 'view=link-expired&scheme=dark', 375, 640],
  ['account-rail-light', 'view=account-rail&scheme=light', 1280, 560],
  ['account-phone-dark', 'view=account-phone&scheme=dark', 375, 520],
  ['toast-laptop-light', 'view=toast&scheme=light', 1280, 600],
];
const browser = await chromium.launch();
for (const [name, query, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`file://${dir}/sign-in.html?${query}`);
  await page.screenshot({ path: `${dir}/${name}.png` });
  await page.close();
}
await browser.close();
