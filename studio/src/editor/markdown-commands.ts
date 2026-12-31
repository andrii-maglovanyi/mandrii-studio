/**
 * The Markdown toolbar's commands (add-studio-post-editor design.md §5): pure functions
 * from the text and the selection to one edit, so they are tested without a browser.
 */

/** A selection in the text, in UTF-16 offsets as a textarea reports it. */
export interface Selection {
  start: number;
  end: number;
}

/** Replace `from`–`to` of the text with `insert`, then select `selection` in the result. */
export interface Edit {
  from: number;
  to: number;
  insert: string;
  selection: Selection;
}

export type Command = (text: string, selection: Selection) => Edit;

/**
 * Wraps the selection in `before`/`after`, or inserts a selected placeholder at the cursor.
 * Spaces at the selection's edges stay outside: `** bright**` isn't bold in CommonMark.
 */
function wrap(before: string, after: string, placeholder: string): Command {
  return (text, { start, end }) => {
    const selected = text.slice(start, end);
    const blank = selected.trim() === '';
    const inner = blank ? placeholder : selected.trim();
    const lead = blank ? selected : selected.slice(0, selected.length - selected.trimStart().length);
    const trail = blank ? '' : selected.slice(selected.trimEnd().length);
    const at = start + lead.length + before.length;
    return { from: start, to: end, insert: lead + before + inner + after + trail, selection: { start: at, end: at + inner.length } };
  };
}

/** The start of the line `offset` is on. */
function lineStart(text: string, offset: number): number {
  // lastIndexOf takes a negative position as 0, which would find a newline at 0 itself.
  return offset === 0 ? 0 : text.lastIndexOf('\n', offset - 1) + 1;
}

/** The longest run of `char` in `text`. */
function longestRun(text: string, char: string): number {
  let longest = 0;
  let run = 0;
  for (const c of text) {
    run = c === char ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/**
 * Prefixes every line the selection touches (the Nth line gets `prefix(N)`), keeping the
 * same text selected.
 */
function prefixLines(prefix: (index: number) => string): Command {
  return (text, { start, end }) => {
    const from = lineStart(text, start);
    // Whole lines selected end after their newline: the line after them isn't selected.
    const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
    const lines = text.slice(from, last).split('\n');
    const prefixed = lines.map((line, index) => prefix(index) + line);
    const first = prefix(0).length;
    const added = prefixed.join('\n').length - (last - from);
    return { from, to: last, insert: prefixed.join('\n'), selection: { start: start + first, end: end + added } };
  };
}

/** An ATX heading marker at a line's start: one to six # and a space or tab (CommonMark). */
const headingMarker = /^#{1,6}[ \t]+/;

/**
 * The cursor's line becomes a "# " heading: a heading marker already there is replaced, so
 * Heading on "## Title" gives "# Title", never "# ## Title" (improve-studio-editor-usability
 * design.md §11). Offsets inside the old marker move to the end of the new one.
 */
const heading: Command = (text, { start, end }) => {
  const from = lineStart(text, start);
  const old = headingMarker.exec(text.slice(from))?.[0] ?? '';
  const marker = '# ';
  const moved = (offset: number) => (offset < from + old.length ? from + marker.length : offset - old.length + marker.length);
  return { from, to: from + old.length, insert: marker, selection: { start: moved(start), end: moved(end) } };
};

/** Inline code: a backtick run longer than any inside, with a space against a backtick at an edge. */
const inlineCode: Command = (text, { start, end }) => {
  const inner = start === end ? 'code' : text.slice(start, end);
  const ticks = '`'.repeat(longestRun(inner, '`') + 1);
  const pad = inner.startsWith('`') || inner.endsWith('`') ? ' ' : '';
  const at = start + ticks.length + pad.length;
  return { from: start, to: end, insert: ticks + pad + inner + pad + ticks, selection: { start: at, end: at + inner.length } };
};

/**
 * A fenced block over whole lines: from the start of the selection's first line to the end
 * of its last (a selection ending after a newline ends on the line before), with each fence
 * on a line of its own, longer than any backtick run inside.
 */
const codeBlock: Command = (text, { start, end }) => {
  const from = lineStart(text, start);
  const last = text[end - 1] === '\n' ? end - 1 : end;
  const lineEnd = text.indexOf('\n', last);
  const to = lineEnd === -1 ? text.length : lineEnd;
  const inner = text.slice(from, to);
  const fence = '`'.repeat(Math.max(3, longestRun(inner, '`') + 1));
  const at = from + fence.length + 1;
  return { from, to, insert: `${fence}\n${inner}\n${fence}`, selection: { start: at, end: at + inner.length } };
};

/** Inline code on one line; a fenced block when the selection covers several. */
const code: Command = (text, selection) =>
  text.slice(selection.start, selection.end).includes('\n') ? codeBlock(text, selection) : inlineCode(text, selection);

/** `[text](https://)`: the selection becomes the text and the address is selected; with none, the text is. */
const link: Command = (text, { start, end }) => {
  const address = 'https://';
  if (start === end) {
    return { from: start, to: end, insert: `[text](${address})`, selection: { start: start + 1, end: start + 5 } };
  }
  const label = text.slice(start, end);
  const at = start + label.length + 3;
  return { from: start, to: end, insert: `[${label}](${address})`, selection: { start: at, end: at + address.length } };
};

/**
 * Heading inserts "# ": the site moves every heading down one level under the post's
 * title, so "#" is the h2 right under it (design.md §5).
 */
export const markdownCommands = {
  heading,
  bold: wrap('**', '**', 'bold text'),
  // `*`, not `_`: CommonMark ignores `_` inside a word, as in un_believ_able.
  italic: wrap('*', '*', 'italic text'),
  link,
  bulletList: prefixLines(() => '- '),
  numberedList: prefixLines((index) => `${String(index + 1)}. `),
  quote: prefixLines(() => '> '),
  code,
} satisfies Record<string, Command>;

/** The text after an edit, with the selection the edit asks for. */
export function applyEdit(text: string, edit: Edit): { text: string; selection: Selection } {
  return { text: text.slice(0, edit.from) + edit.insert + text.slice(edit.to), selection: edit.selection };
}
