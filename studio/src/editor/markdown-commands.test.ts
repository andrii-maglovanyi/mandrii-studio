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
    expect(run('italic', 'Cold and [bright].')).toBe('Cold and *[bright]*.');
  });

  it('insert a selected placeholder at the cursor', () => {
    expect(run('bold', 'Cold |')).toBe('Cold **[bold text]**');
    expect(run('italic', '|')).toBe('*[italic text]*');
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
  // A line that is a heading already gets "# " as its marker, never a second one
  // (specs/studio-editor "Heading on a heading", improve-studio-editor-usability design.md §11).
  it('makes an existing heading marker "# " instead of adding one', () => {
    expect(run('heading', '## Wri|ting')).toBe('# Wri|ting');
    expect(run('heading', 'Intro\n## Wri|ting\nMore')).toBe('Intro\n# Wri|ting\nMore');
    expect(run('heading', '###### a|')).toBe('# a|');
    expect(run('heading', '##\ta|')).toBe('# a|');
  });

  it('leaves a "# " heading as it is', () => {
    expect(run('heading', '# Wri|ting')).toBe('# Wri|ting');
    expect(run('heading', '# [Writing]')).toBe('# [Writing]');
  });

  it('keeps the selection on the text when the marker shrinks', () => {
    expect(run('heading', '### [Writing] plans')).toBe('# [Writing] plans');
  });

  it('moves a cursor inside the old marker to the end of the new one', () => {
    expect(run('heading', '#|# a')).toBe('# |a');
  });

  it('treats a # with no space after it as text', () => {
    expect(run('heading', '#hash|tag')).toBe('# #hash|tag');
    expect(run('heading', '####### a|')).toBe('# ####### a|');
  });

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

// Third code review of add-studio-post-editor: each command must give Markdown that renders.
describe('Markdown that renders as meant', () => {
  it('Heading and lists at the very start of a body that begins with a blank line', () => {
    expect(run('heading', '|\nabc')).toBe('# |\nabc');
    expect(run('bulletList', '|\nabc')).toBe('- |\nabc');
  });

  it('Italic inside a word uses * (CommonMark ignores _ inside words)', () => {
    expect(run('italic', 'un[believ]able')).toBe('un*[believ]*able');
  });

  it('Bold and Italic leave spaces at the selection’s edges outside', () => {
    expect(run('bold', 'Cold and[ bright ]now')).toBe('Cold and **[bright]** now');
    expect(run('italic', 'a[ b]')).toBe('a *[b]*');
  });

  it('inline Code around a backtick uses a longer run, padded when it touches one', () => {
    expect(run('code', 'Use [a`b] here')).toBe('Use ``[a`b]`` here');
    expect(run('code', '[`x]')).toBe('`` [`x] ``');
  });

  it('block Code takes whole lines and puts each fence on its own line', () => {
    expect(run('code', 'say [one\ntwo] end')).toBe('```\n[say one\ntwo end]\n```');
    expect(run('code', '[one\ntwo\n]three')).toBe('```\n[one\ntwo]\n```\nthree');
  });

  it('block Code around a fence uses a longer one', () => {
    expect(run('code', '[a\n```\nb]')).toBe('````\n[a\n```\nb]\n````');
  });
});
