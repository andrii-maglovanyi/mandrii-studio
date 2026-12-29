import { chromium } from '@playwright/test';
const dir = process.argv[2];
const shots = [
  ['desktop', 1280, 760, 'light', 'menu'],
  ['desktop', 1280, 760, 'dark', 'dialog'],
  ['desktop', 1280, 560, 'light', 'empty'],
  ['phone', 375, 812, 'light', 'normal'],
  ['phone', 375, 812, 'dark', 'error'],
];
const browser = await chromium.launch();
for (const layout of ['sidebar', 'tabs']) {
  for (const [kind, w, h, scheme, state] of shots) {
    if (layout === 'tabs' && kind === 'phone' && scheme === 'dark') continue;
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(`file://${dir}/index.html?layout=${layout}&scheme=${scheme}&state=${state}`);
    await page.screenshot({ path: `${dir}/${layout}-${kind}-${scheme}-${state}.png` });
    await page.close();
  }
}
await browser.close();
