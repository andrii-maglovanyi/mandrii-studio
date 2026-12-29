import { expect, test, type Locator, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { chooseTheme, themeSetups } from './theme-setups.ts';

// The shadcn components as the studio renders them (upgrade-studio-post-list design.md
// §1, §7): their colours in both themes, followed from the system or chosen
// (add-studio-theme-toggle), AA contrast for text, and no animation when the system asks
// for reduced motion.
test.use({ baseURL: servers.actions });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

/** WCAG contrast ratio between two computed `rgb(…)` colours. */
function contrast(foreground: string, background: string): number {
  const luminance = (colour: string) => {
    const [r = 0, g = 0, b = 0] = (colour.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const channel = (value: number) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/**
 * The colour behind an element, as sRGB: its background and its ancestors' up to the
 * first opaque one, painted in order on a canvas, which composites any colour syntax
 * (oklab, color-mix, translucent) the way the page does.
 */
async function backgroundOf(target: Locator): Promise<string> {
  return target.evaluate((el) => {
    const layers: string[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const colour = getComputedStyle(node).backgroundColor;
      layers.push(colour);
      const probe = document.createElement('canvas').getContext('2d');
      if (probe === null) break;
      probe.fillStyle = colour;
      probe.fillRect(0, 0, 1, 1);
      if (probe.getImageData(0, 0, 1, 1).data[3] === 255) break;
    }
    const context = document.createElement('canvas').getContext('2d');
    if (context === null) return 'rgb(255, 255, 255)';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 1, 1);
    for (const colour of layers.reverse()) {
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
  });
}

/** A computed colour's alpha: the value after `/` in oklab() or color(), or rgba()'s fourth, else 1. */
function alphaOf(colour: string): number {
  const slash = /\/\s*([\d.]+)\s*\)$/.exec(colour);
  if (slash) return Number(slash[1]);
  const rgba = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(colour);
  return rgba ? Number(rgba[1]) : 1;
}

async function expectReadable(target: Locator, name: string) {
  const colour = await target.evaluate((el) => getComputedStyle(el).color);
  const background = await backgroundOf(target);
  expect(contrast(colour, background), `${name}: ${colour} on ${background}`).toBeGreaterThanOrEqual(4.5);
}

/**
 * A focus indicator that is solid, at least 2 px, and 3:1 against both colours it
 * touches: the focused element's own background and the surface around it (WCAG 1.4.11).
 */
async function expectFocusIndicator(target: Locator, surface: Locator, name: string) {
  const outline = await target.evaluate((el) => {
    const style = getComputedStyle(el);
    return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth), colour: style.outlineColor };
  });
  expect(outline.style, `${name}: outline style`).toBe('solid');
  expect(outline.width, `${name}: outline width`).toBeGreaterThanOrEqual(2);
  for (const background of [await backgroundOf(target), await backgroundOf(surface)]) {
    expect(contrast(outline.colour, background), `${name}: ${outline.colour} on ${background}`).toBeGreaterThanOrEqual(3);
  }
}

async function openMenu(page: Page, name: string) {
  await page.getByRole('button', { name: `Actions for ${name}` }).filter({ visible: true }).click();
  return page.getByRole('menu');
}

const palette = {
  light: { popover: 'rgb(255, 255, 255)', destructive: 'rgb(185, 28, 28)', published: 'rgb(233, 247, 238)', border: 'rgb(226, 232, 240)' },
  dark: { popover: 'rgb(39, 39, 42)', destructive: 'rgb(252, 165, 165)', published: 'rgb(17, 48, 29)', border: 'rgb(63, 63, 70)' },
} as const;

for (const { name, system, chosen, shows: scheme } of themeSetups) {
  test.describe(name, () => {
    test.use({ colorScheme: system });
    test.beforeEach(async ({ context }) => {
      if (chosen !== undefined) await chooseTheme(context, chosen);
    });

    test('the menu: popover colours, Delete in the destructive colour, all text AA', async ({ page }) => {
      await page.goto('/');
      const menu = await openMenu(page, 'Hello');

      await expect(menu).toHaveCSS('background-color', palette[scheme].popover);
      await expect(menu.getByRole('menuitem', { name: 'Delete' })).toHaveCSS('color', palette[scheme].destructive);
      for (const item of await menu.getByRole('menuitem').all()) await expectReadable(item, await item.innerText());
    });

    test('the delete dialog: popover colours, readable text and a readable Delete button', async ({ page }) => {
      await page.goto('/');
      await openMenu(page, 'Hello');
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      const dialog = page.getByRole('alertdialog');

      await expect(dialog).toHaveCSS('background-color', palette[scheme].popover);
      await expectReadable(dialog.getByRole('heading'), 'title');
      await expectReadable(dialog.getByText("This can't be undone."), 'description');
      await expectReadable(dialog.getByRole('button', { name: 'Cancel' }), 'Cancel');
      const remove = dialog.getByRole('button', { name: 'Delete' });
      await expect(remove).toHaveCSS('color', palette[scheme].destructive);
      await expectReadable(remove, 'Delete');
      // shadcn's `dark:` classes must follow the theme too: its tint is 10% in light, 20% in dark.
      const tint = await remove.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(alphaOf(tint), tint).toBeCloseTo(scheme === 'dark' ? 0.2 : 0.1, 2);
    });

    test('a menu item focused from the keyboard has a solid 2 px outline at 3:1', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Actions for Hello' }).filter({ visible: true }).focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowDown');

      const focused = page.locator('[role="menuitem"]:focus');
      await expect(focused).toHaveCount(1);
      await expectFocusIndicator(focused, page.getByRole('menu'), await focused.innerText());
    });

    test('the delete dialog’s buttons, focused from the keyboard, have a solid 2 px outline at 3:1', async ({ page }) => {
      await page.goto('/');
      await openMenu(page, 'Hello');
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: 'Delete' })).toBeFocused();
      // The buttons sit on the footer's band, so that is the colour around their outline.
      const footer = dialog.locator('[data-slot="alert-dialog-footer"]');
      await expectFocusIndicator(dialog.getByRole('button', { name: 'Delete' }), footer, 'Delete');
      await page.keyboard.press('Shift+Tab');
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await expectFocusIndicator(dialog.getByRole('button', { name: 'Cancel' }), footer, 'Cancel');
    });

    // A border with no colour class is the text colour in Tailwind 4, which drew a bright line
    // along the top of the dark sheet: borders default to the theme's hairline.
    test('the phone sheet’s top edge is the theme hairline, not the text colour', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto('/');
      await page.getByRole('button', { name: 'Actions for Hello' }).filter({ visible: true }).click();

      const sheet = page.getByRole('dialog', { name: 'Hello' });
      await expect(sheet).toHaveCSS('border-top-width', '1px');
      await expect(sheet).toHaveCSS('border-top-color', palette[scheme].border);
    });

    test('the status badges and phone status words are AA', async ({ page }) => {
      await page.goto('/');
      const published = page.locator('main tbody').getByText('Published', { exact: true }).first();
      await expect(published).toHaveCSS('background-color', palette[scheme].published);
      for (const word of ['Draft', 'Published']) {
        await expectReadable(page.locator('main tbody').getByText(word, { exact: true }).first(), `${word} badge`);
      }

      await page.setViewportSize({ width: 375, height: 812 });
      const rows = page.getByRole('list', { name: 'Posts' });
      for (const word of ['Draft', 'Published']) {
        await expectReadable(rows.getByText(word, { exact: true }).first(), `${word} on a phone`);
      }
      await expectReadable(page.getByRole('searchbox', { name: 'Search posts' }), 'search text');
    });
  });
}

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the menu and the dialog open without animation', async ({ page }) => {
    await page.goto('/');
    const menu = await openMenu(page, 'Hello');
    await expect(menu).toHaveCSS('animation-name', 'none');

    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCSS('animation-name', 'none');
  });
});

test('without reduced motion, the menu animates in', async ({ page }) => {
  await page.goto('/');
  const menu = await openMenu(page, 'Hello');

  await expect(menu).not.toHaveCSS('animation-name', 'none');
});
