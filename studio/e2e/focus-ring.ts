import type { Locator, Page } from '@playwright/test';

/** The light theme's ring colour (#c2410c), which the focus outline uses. */
const ring = [194, 65, 12] as const;

/** How far around the element's box to look: the outline sits within 4 px of it, inside or out. */
const margin = 6;

export type RingSides = { top: number; right: number; bottom: number; left: number };

/**
 * How many ring-coloured pixels the page actually paints along each side of the focused
 * element, read from a screenshot, so an outline a scrolling parent clips shows as a
 * missing side (polish-studio-list review). Corners are left out: a vertical edge would
 * otherwise count for the top and bottom too.
 */
export async function paintedRing(page: Page, target: Locator): Promise<RingSides> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('the focused element has no box');
  const clip = {
    x: Math.max(0, Math.floor(box.x) - margin),
    y: Math.max(0, Math.floor(box.y) - margin),
    width: Math.ceil(box.width) + 2 * margin,
    height: Math.ceil(box.height) + 2 * margin,
  };
  const png = (await page.screenshot({ clip })).toString('base64');
  // A blank page, so the studio's Content-Security-Policy doesn't apply to the data URL.
  const scratch = await page.context().newPage();
  try {
    return await scratch.evaluate(
      async ({ png, ring, band }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (context === null) throw new Error('no 2d canvas');
        context.drawImage(image, 0, 0);
        const { data, width, height } = context.getImageData(0, 0, image.width, image.height);
        const isRing = (x: number, y: number) => {
          const i = (y * width + x) * 4;
          const [r = 0, g = 0, b = 0] = data.subarray(i, i + 3);
          return Math.abs(r - ring[0]) + Math.abs(g - ring[1]) + Math.abs(b - ring[2]) < 60;
        };
        const count = (x0: number, x1: number, y0: number, y1: number) => {
          let n = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (isRing(x, y)) n++;
          return n;
        };
        return {
          top: count(band + 2, width - band - 2, 0, band + 4),
          bottom: count(band + 2, width - band - 2, height - band - 4, height),
          left: count(0, band + 4, band + 2, height - band - 2),
          right: count(width - band - 4, width, band + 2, height - band - 2),
        };
      },
      { png, ring, band: margin },
    );
  } finally {
    await scratch.close();
  }
}
