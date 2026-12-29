import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

// The studio's @theme switches Tailwind's palette off, so a class naming a colour
// the theme lacks, or a variant nothing defines, generates no CSS and no error.
// These tests build every class the shadcn components use with the studio's own
// globals.css and fail on any that come out empty (design.md §1).

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '../../app');
const nodeModules = join(here, '../../../../node_modules');

/** Where `@import '…'` in globals.css points: a package's stylesheet or a file next to it. */
function stylesheetPath(id: string, base: string): string {
  if (id === 'tailwindcss') return join(nodeModules, 'tailwindcss/index.css');
  if (id === 'tw-animate-css') return join(nodeModules, 'tw-animate-css/dist/tw-animate.css');
  return join(base, id);
}

async function compileGlobals() {
  return compile(readFileSync(join(appDir, 'globals.css'), 'utf8'), {
    base: appDir,
    loadStylesheet: (id: string, base: string) => {
      const path = stylesheetPath(id, base);
      return Promise.resolve({ path, base: dirname(path), content: readFileSync(path, 'utf8') });
    },
  });
}

/** The text of the call that starts at `start`, up to its matching closing parenthesis. */
function callText(source: string, start: number, open: number): string {
  let depth = 0;
  for (let end = open; end < source.length; end++) {
    if (source[end] === '(') depth++;
    if (source[end] === ')' && --depth === 0) return source.slice(start, end);
  }
  return source.slice(start);
}

/** The classes in a call's string literals, leaving out object keys ("icon-xs": …) and defaultVariants. */
function classesIn(text: string): string[] {
  const classList = text.split('defaultVariants')[0] ?? '';
  return [...classList.matchAll(/"([^"\n]*)"(?!\s*:)/g)].flatMap((literal) => (literal[1] ?? '').split(/\s+/)).filter((name) => /[a-z]/.test(name));
}

/** Every class in the string literals passed to `cn(…)` and `cva(…)` in the components. */
function componentClasses(): string[] {
  const classes = new Set<string>();
  for (const file of readdirSync(here).filter((name) => name.endsWith('.tsx'))) {
    const source = readFileSync(join(here, file), 'utf8');
    for (const call of source.matchAll(/\b(?:cn|cva)\(/g)) {
      for (const name of classesIn(callText(source, call.index, call.index + call[0].length - 1))) classes.add(name);
    }
  }
  return [...classes];
}

/** A class as it appears in a CSS selector. */
function selectorFor(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
}

// Classes that only mark an element for another class to target (group names,
// slot markers) and generate no CSS of their own.
const markers = new Set(['group/button', 'group/badge', 'group/dropdown-menu-item', 'group/alert-dialog-content', 'group/sheet-content', 'group/popover-content']);

// Variables set elsewhere: Tailwind's own (--tw-*, --default-* with fallbacks), and
// Base UI's, written as inline styles on the popup at run time.
const fromElsewhere = /^--(tw(-|$)|default-|available-height$|anchor-width$|transform-origin$)/;

describe('shadcn component classes', () => {
  it('finds the classes it checks', () => {
    expect(componentClasses().length).toBeGreaterThan(100);
  });

  it('generates CSS for every class the components use', async () => {
    const compiler = await compileGlobals();
    const missing = componentClasses().filter((name) => !markers.has(name) && !compiler.build([name]).includes(`.${selectorFor(name)}`));

    expect(missing).toEqual([]);
  });

  it('defines every CSS variable the components read', async () => {
    const compiler = await compileGlobals();
    const css = compiler.build(componentClasses());
    const read = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1] ?? ''));
    const undefinedVariables = [...read].filter((name) => !css.includes(`${name}:`) && !fromElsewhere.test(name));

    expect(undefinedVariables).toEqual([]);
  });
});
