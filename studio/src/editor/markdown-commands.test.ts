import { describe, expect, it } from 'vitest';
import { applyEdit, markdownCommands, type Selection } from './markdown-commands.ts';

/** Runs a command on `text` with the selection marked by [ and ] (or a | for a cursor). */
function run(command: keyof typeof markdownCommands, marked: string): string {
  const cursor = marked.indexOf('|');
  const selection: Selection =
    cursor === -1 ? { start: marked.indexOf('['), end: marked.indexOf(']') - 1 } : { start: cursor, end: cursor };
  const text = marked.replace(/[[\]|]/gu, '');
  const { text: result, selection: after } = applyEdit(text, markdownCommands[command](text, selection));
  // The result with the selection after the command marked the same way.
  if (after.start === after.end) return `${result.slice(0, after.start)}|${result.slice(after.start)}`;
  return `${result.slice(0, after.start)}[${result.slice(after.start, after.end)}]${result.slice(after.end)}`;
}

describe('Bold and Italic', () => {
  it('wrap the selection and keep it selected', () => {
    expect(run('bold', 'Cold and [bright].')).toBe('Cold and **[bright]**.');
    expect(run('italic', 'Cold and [bright].')).toBe('Cold and _[bright]_.');
  });

  it('insert a selected placeholder at the cursor', () => {
    expect(run('bold', 'Cold |')).toBe('Cold **[bold text]**');
    expect(run('italic', '|')).toBe('_[italic text]_');
  });
});

describe('Link', () => {
  it('inserts [text](https://) with text selected at the cursor', () => {
    expect(run('link', 'See |')).toBe('See [[text]](https://)');
  });

  it('uses the selection as the text and selects the address', () => {
    expect(run('link', 'See [my notes].')).toBe('See [my notes]([https://]).');
  });
});

describe('Heading', () => {
  it('starts the cursor’s line with "# ", the level under the page title', () => {
    expect(run('heading', 'Intro\nWri|ting\nMore')).toBe('Intro\n# Wri|ting\nMore');
  });

  it('works on the first line and on an empty body', () => {
    expect(run('heading', 'Wri|ting')).toBe('# Wri|ting');
    expect(run('heading', '|')).toBe('# |');
  });
});

describe('lists and Quote', () => {
  it('prefix every line the selection touches, keeping it selected', () => {
    expect(run('bulletList', 'a\n[one\ntwo]\nb')).toBe('a\n- [one\n- two]\nb');
    expect(run('quote', '[one\ntwo]')).toBe('> [one\n> two]');
  });

  it('number the lines in order', () => {
    expect(run('numberedList', '[one\ntwo\nthree]')).toBe('1. [one\n2. two\n3. three]');
  });

  it('prefix the line of a cursor', () => {
    expect(run('bulletList', 'on|e')).toBe('- on|e');
  });

  it('include a line whose start is inside the selection', () => {
    expect(run('bulletList', 'o[ne\ntw]o')).toBe('- o[ne\n- tw]o');
  });

  // Code review: a selection of whole lines ends after their newline; the next line isn't selected.
  it('leave the line after a selection that ends with a newline alone', () => {
    expect(run('bulletList', '[one\ntwo\n]three')).toBe('- [one\n- two\n]three');
    expect(run('numberedList', '[one\ntwo\n]three')).toBe('1. [one\n2. two\n]three');
    expect(run('quote', '[one\ntwo\n]three')).toBe('> [one\n> two\n]three');
  });
});

describe('Code', () => {
  it('wraps a selection on one line in backticks', () => {
    expect(run('code', 'Run [npm test] now')).toBe('Run `[npm test]` now');
  });

  it('inserts a selected placeholder at the cursor', () => {
    expect(run('code', 'Run |')).toBe('Run `[code]`');
  });

  it('fences a selection over several lines', () => {
    expect(run('code', '[one\ntwo]')).toBe('```\n[one\ntwo]\n```');
  });
});
