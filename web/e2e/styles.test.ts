import { expect, test, type Locator } from '@playwright/test';

// The styles the site relies on, checked so a restyle (add-tailwind) can't quietly lose
// them. The site has no design yet and shows post bodies with the browser's own styles:
// these checks fail if a CSS reset (such as Tailwind's Preflight) strips them.
test.use({ javaScriptEnabled: false });

function css(target: Locator, property: string) {
  return target.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);
}

async function px(target: Locator, property: string) {
  return Number.parseFloat(await css(target, property));
}

test('the post list shows no bullets, and its dates are smaller than the text and a different colour', async ({ page }) => {
  await page.goto('/');
  const list = page.getByRole('main').getByRole('list');
  await expect(list).toHaveCSS('list-style-type', 'none');

  const meta = list.locator('time').first().locator('..');
  const body = page.locator('body');
  expect(await px(meta, 'font-size')).toBeLessThan(await px(body, 'font-size'));
  const colour = await css(meta, 'color');
  expect(colour).not.toBe(await css(body, 'color'));
  expect(isGrey(colour), colour).toBe(true);
});

/**
 * A neutral grey. Browsers report Tailwind's colours in the space they were written in:
 * `rgb()` greys have equal channels; `lab()`/`oklab()` greys have a = b = 0, and
 * `lch()`/`oklch()` greys have chroma 0.
 */
function isGrey(colour: string) {
  const rgb = /^rgba?\((\d+), (\d+), (\d+)/.exec(colour);
  if (rgb) return rgb[1] === rgb[2] && rgb[2] === rgb[3];
  const lab = /^(?:ok)?lab\(\S+ (\S+) ([^\s)]+)/.exec(colour);
  if (lab) return Number(lab[1]) === 0 && Number(lab[2]) === 0;
  const lch = /^(?:ok)?lch\(\S+ (\S+)/.exec(colour);
  return lch !== null && Number(lch[1]) === 0;
}

test.describe('a post body keeps the browser styles for Markdown', () => {
  test.beforeEach(async ({ page }) => {
    const res = await page.goto('/posts/markdown');
    expect(res?.status()).toBe(200);
  });

  test('headings are larger than the text', async ({ page }) => {
    const article = page.locator('main article');
    const heading = article.getByRole('heading', { level: 3, name: 'Heading', exact: true });
    const paragraph = article.locator('p', { hasText: 'text' }).first();
    expect(await px(heading, 'font-size')).toBeGreaterThan(await px(paragraph, 'font-size'));
  });

  test('lists show bullets', async ({ page }) => {
    const list = page.locator('main article ul:not(.contains-task-list)');
    await expect(list).toHaveCSS('list-style-type', 'disc');
  });

  test('links are underlined', async ({ page }) => {
    const link = page.locator('main article').getByRole('link', { name: 'site', exact: true });
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
  });
});
