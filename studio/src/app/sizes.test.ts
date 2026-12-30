import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

// The studio's few text sizes and radii off Tailwind's scale have names in globals.css's
// @theme, so a new screen reuses them instead of adding one more (polish-studio-list
// design.md §6).

const appDir = dirname(fileURLToPath(import.meta.url));
const nodeModules = join(appDir, '../../../node_modules');

function stylesheetPath(id: string, base: string): string {
  if (id === 'tailwindcss') return join(nodeModules, 'tailwindcss/index.css');
  if (id === 'tw-animate-css') return join(nodeModules, 'tw-animate-css/dist/tw-animate.css');
  return join(base, id);
}

async function cssFor(classes: string[]): Promise<string> {
  const compiler = await compile(readFileSync(join(appDir, 'globals.css'), 'utf8'), {
    base: appDir,
    loadStylesheet: (id: string, base: string) => {
      const path = stylesheetPath(id, base);
      return Promise.resolve({ path, base: dirname(path), content: readFileSync(path, 'utf8') });
    },
  });
  return compiler.build(classes);
}

/** The declarations of one class's rule, such as `font-size: var(--text-meta)`. */
function rule(css: string, className: string): string {
  const start = css.indexOf(`.${className} {`);
  if (start === -1) return '';
  return css.slice(start, css.indexOf('}', start));
}

/** The value a theme variable has in the built CSS's :root. */
function themeValue(css: string, name: string): string | undefined {
  return new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
}

describe('named sizes', () => {
  it('no component in src/app writes an arbitrary text size or radius', () => {
    const offenders: string[] = [];
    for (const file of readdirSync(appDir).filter((name) => name.endsWith('.tsx'))) {
      const source = readFileSync(join(appDir, file), 'utf8');
      for (const match of source.matchAll(/(?:text-\[[\d.]+rem\]|rounded(?:-[a-z]+)?-\[\d+px\])/g)) {
        offenders.push(`${file}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it.each([
    ['text-meta', '--text-meta', '0.8125rem', 'font-size'],
    ['text-control', '--text-control', '0.9375rem', 'font-size'],
    ['text-sheet-title', '--text-sheet-title', '1.0625rem', 'font-size'],
    ['text-page-title', '--text-page-title', '1.75rem', 'font-size'],
    ['rounded-tile', '--radius-tile', '0.625rem', 'border-radius'],
    ['rounded-t-sheet', '--radius-sheet', '1.125rem', 'border-top-left-radius'],
  ])('%s is %s, %s', async (className, variable, value, property) => {
    const css = await cssFor([className]);

    expect(rule(css, className)).toContain(`${property}: var(${variable})`);
    expect(themeValue(css, variable)).toBe(value);
  });

  it('a named text size sets no line height, as the arbitrary sizes it replaces did', async () => {
    const css = await cssFor(['text-meta']);

    expect(rule(css, 'text-meta')).not.toContain('line-height');
  });
});
