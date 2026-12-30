'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { FieldProblem, problemProps } from './field-problem.tsx';
import { addTag } from './rules.ts';

interface TagsFieldProps {
  tags: readonly string[];
  onChange: (tags: string[]) => void;
  /** A problem from saving, such as a name another tag has in another form. */
  problem?: string;
  /** Larger targets in the phone's sheet. */
  touch?: boolean;
  /** Nothing can be added or removed (while a new post is created). */
  readOnly?: boolean;
}

/**
 * The post's tags (add-studio-post-editor design.md §10): each with a remove button, then a
 * field where Enter or a comma adds the name typed, checked by the API's rules first. In an
 * empty field Backspace moves to the last remove button rather than deleting a tag, which
 * one stray key would otherwise do.
 */
export function TagsField({ tags, onChange, problem, touch = false, readOnly = false }: Readonly<TagsFieldProps>) {
  const [draft, setDraft] = useState('');
  const [refusal, setRefusal] = useState<string | undefined>();
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // After a remove button is pressed, focus goes to the button now in its place, else the
  // one before it, else the field, rather than to the page (code review).
  const removedAt = useRef<number | null>(null);
  useEffect(() => {
    const index = removedAt.current;
    if (index === null) return;
    removedAt.current = null;
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [];
    (buttons[Math.min(index, buttons.length - 1)] ?? input.current)?.focus();
  }, [tags]);
  const inputId = useId();
  const shown = refusal ?? problem;

  function commit() {
    if (readOnly) return;
    const result = addTag(tags, draft);
    if (result.ok) {
      onChange([...tags, result.name]);
      setDraft('');
      setRefusal(undefined);
    } else if ('message' in result) {
      setRefusal(result.message);
    } else {
      setDraft('');
    }
  }

  return (
    <>
      {tags.length > 0 && (
        <ul ref={list} className="mb-2 flex flex-wrap gap-1.5" aria-label="Tags">
          {tags.map((name, index) => (
            <li key={name} className={`inline-flex max-w-full items-center rounded-full bg-muted pl-2.5 font-medium ${touch ? 'min-h-9 text-sm' : 'min-h-7 text-meta'}`}>
              {/* A 50-character name with no space wraps inside the chip (second code review). */}
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              <button
                type="button"
                aria-label={`Remove tag ${name}`}
                className={`grid cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-foreground ${touch ? 'size-11 -my-1' : 'ml-0.5 size-6'}`}
                disabled={readOnly}
                onClick={() => {
                  removedAt.current = index;
                  onChange(tags.filter((_, i) => i !== index));
                }}
              >
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {tags.length === 0 && <ul className="sr-only" aria-label="Tags" />}
      <input
        ref={input}
        id={inputId}
        data-field="tags"
        readOnly={readOnly}
        aria-label="Add a tag"
        placeholder="Add a tag"
        className={`w-full min-w-0 rounded-tile border border-border bg-transparent px-3 placeholder:text-muted-foreground ${touch ? 'h-11 text-base' : 'h-9.5 text-sm'}`}
        value={draft}
        {...problemProps(shown, `${inputId}-problem`)}
        onChange={(event) => {
          setDraft(event.target.value);
          setRefusal(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Backspace' && draft === '' && tags.length > 0) {
            event.preventDefault();
            list.current?.querySelector<HTMLButtonElement>('li:last-child button')?.focus();
          }
        }}
      />
      <FieldProblem problem={shown} id={`${inputId}-problem`} />
      <p className="mt-1.5 text-meta text-muted-foreground">Enter or comma adds it. Up to 5.</p>
    </>
  );
}
