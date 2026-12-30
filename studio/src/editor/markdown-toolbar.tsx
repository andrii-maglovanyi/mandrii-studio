'use client';

import { Toolbar } from '@base-ui/react/toolbar';
import { Bold, Code, Heading, Italic, Link, List, ListOrdered, TextQuote, type LucideIcon } from 'lucide-react';
import type { RefObject } from 'react';
import { markdownCommands, type Edit } from './markdown-commands.ts';

type CommandName = keyof typeof markdownCommands;

const tools: readonly { command: CommandName; label: string; icon: LucideIcon }[] = [
  { command: 'heading', label: 'Heading', icon: Heading },
  { command: 'bold', label: 'Bold', icon: Bold },
  { command: 'italic', label: 'Italic', icon: Italic },
  { command: 'link', label: 'Link', icon: Link },
  { command: 'bulletList', label: 'Bulleted list', icon: List },
  { command: 'numberedList', label: 'Numbered list', icon: ListOrdered },
  { command: 'quote', label: 'Quote', icon: TextQuote },
  { command: 'code', label: 'Code', icon: Code },
];

/** The keys that run a command in the body, with Cmd on a Mac and Ctrl elsewhere. */
export const shortcutCommands: Readonly<Record<string, CommandName>> = { b: 'bold', i: 'italic', k: 'link' };

/**
 * Applies one command to the body (add-studio-post-editor design.md §5). insertText keeps the
 * browser's own undo, so Cmd/Ctrl+Z undoes it; it fires the input event the controlled field
 * reads. Where a browser refuses it, setRangeText inserts the same text without undo for
 * that step, and the new value is passed on by hand.
 */
export function runCommand(field: HTMLTextAreaElement, command: CommandName, onFallback: (value: string) => void) {
  // A read-only body (while a new post is created) takes no edit, by the fallback either.
  if (field.readOnly) return;
  const edit: Edit = markdownCommands[command](field.value, { start: field.selectionStart, end: field.selectionEnd });
  field.focus();
  field.setSelectionRange(edit.from, edit.to);
  // eslint-disable-next-line sonarjs/deprecation -- the one way to insert text with native undo (design.md §5).
  const inserted = document.execCommand('insertText', false, edit.insert);
  if (!inserted) {
    field.setRangeText(edit.insert, edit.from, edit.to);
    onFallback(field.value);
  }
  field.setSelectionRange(edit.selection.start, edit.selection.end);
}

interface MarkdownToolbarProps {
  body: RefObject<HTMLTextAreaElement | null>;
  onFallback: (value: string) => void;
  className?: string;
  /** Classes for each button: smaller on a laptop, 44 px on a phone. */
  buttonClassName?: string;
  /** A rule between the inline tools and the block tools (the laptop's row). */
  separated?: boolean;
}

/**
 * The formatting toolbar: one tab stop, its buttons reached with the arrow keys (Base UI's
 * Toolbar). A press keeps focus in the body: the pointer never moves it to the button.
 */
export function MarkdownToolbar({ body, onFallback, className = '', buttonClassName = '', separated = false }: Readonly<MarkdownToolbarProps>) {
  return (
    <Toolbar.Root aria-label="Formatting" className={`flex items-center text-muted-foreground ${className}`}>
      {tools.map(({ command, label, icon: Icon }, index) => (
        <span key={command} className="contents">
          {separated && index === 4 && <Toolbar.Separator className="mx-1 h-5 w-px bg-border" />}
          <Toolbar.Button
            aria-label={label}
            title={label}
            className={`grid cursor-pointer place-items-center rounded-md hover:bg-muted hover:text-foreground ${buttonClassName}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (body.current !== null) runCommand(body.current, command, onFallback);
            }}
          >
            <Icon className="size-4" aria-hidden />
          </Toolbar.Button>
        </span>
      ))}
    </Toolbar.Root>
  );
}
