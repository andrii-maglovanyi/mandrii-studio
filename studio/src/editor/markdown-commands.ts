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

/** Wraps the selection in `before`/`after`, or inserts a selected placeholder at the cursor. */
function wrap(before: string, after: string, placeholder: string): Command {
  return (text, { start, end }) => {
    const inner = start === end ? placeholder : text.slice(start, end);
    const at = start + before.length;
    return { from: start, to: end, insert: before + inner + after, selection: { start: at, end: at + inner.length } };
  };
}

/** The start of the line `offset` is on. */
function lineStart(text: string, offset: number): number {
  return text.lastIndexOf('\n', offset - 1) + 1;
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

/** The line of the cursor (or of the selection's start) starts with `prefix`. */
function prefixLine(prefix: string): Command {
  return (text, { start, end }) => {
    const from = lineStart(text, start);
    return { from, to: from, insert: prefix, selection: { start: start + prefix.length, end: end + prefix.length } };
  };
}

const inlineCode = wrap('`', '`', 'code');

/** Inline code on one line; a fenced block when the selection covers several. */
const code: Command = (text, selection) => {
  const selected = text.slice(selection.start, selection.end);
  if (!selected.includes('\n')) return inlineCode(text, selection);
  return wrap('```\n', '\n```', '')(text, selection);
};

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
  heading: prefixLine('# '),
  bold: wrap('**', '**', 'bold text'),
  italic: wrap('_', '_', 'italic text'),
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
