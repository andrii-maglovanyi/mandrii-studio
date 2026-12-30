import type { Locator } from '@playwright/test';

/** WCAG contrast ratio between two computed `rgb(…)` colours. */
export function contrast(foreground: string, background: string): number {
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
export async function backgroundOf(target: Locator): Promise<string> {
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
export function alphaOf(colour: string): number {
  const slash = /\/\s*([\d.]+)\s*\)$/.exec(colour);
  if (slash) return Number(slash[1]);
  const rgba = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(colour);
  return rgba ? Number(rgba[1]) : 1;
}
