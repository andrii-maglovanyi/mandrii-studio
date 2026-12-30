'use client';

import { ExternalLink, MoreHorizontal, MoreVertical, Trash2, Undo2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import type { DateView, RowView } from '../list/rows.ts';

/** What a row's menu can do, wired by the list (design.md §6). */
export interface RowActions {
  onToggle: () => void;
  onDelete: () => void;
  /** True while this row's action waits for the API. */
  pending: boolean;
}

const toggleLabel = { draft: 'Publish', published: 'Unpublish' } as const;

/**
 * While the row's action waits its menu button is aria-disabled, not disabled: a
 * natively disabled button drops focus to the page. The menu and sheet refuse to open.
 */
function pendingProps(pending: boolean) {
  return pending ? { 'aria-disabled': true } : {};
}

/** The menu beside the "…" button, from 1024 px. */
export function RowMenu({ row, actions }: Readonly<{ row: RowView; actions: RowActions }>) {
  const ToggleIcon = row.status === 'draft' ? Upload : Undo2;
  return (
    <DropdownMenu
      onOpenChange={(open, details) => {
        if (open && actions.pending) details.cancel();
      }}
    >
      <DropdownMenuTrigger
        className="grid size-8 cursor-pointer place-items-center rounded-lg pointer-coarse:size-11 text-muted-foreground hover:bg-muted hover:text-foreground aria-disabled:cursor-default aria-disabled:opacity-50 data-popup-open:bg-muted data-popup-open:text-foreground"
        aria-label={row.actionsLabel}
        data-row-menu={row.id}
        {...pendingProps(actions.pending)}
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44 rounded-xl p-1.5">
        {row.viewHref !== null && (
          <DropdownMenuItem
            className="h-9 gap-2.5 px-2.5"
            render={<a href={row.viewHref} target="_blank" rel="noopener noreferrer" />}
          >
            <ExternalLink aria-hidden />
            View on site
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="h-9 gap-2.5 px-2.5" onClick={actions.onToggle}>
          <ToggleIcon aria-hidden />
          {toggleLabel[row.status]}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="h-9 gap-2.5 px-2.5" variant="destructive" onClick={actions.onDelete}>
          <Trash2 aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ExactDate({ label, date }: Readonly<{ label: string; date: DateView | null }>) {
  return (
    <p>
      {date === null ? 'Not published' : `${label} ${date.exact}`}
    </p>
  );
}

const sheetAction = 'flex min-h-13 w-full cursor-pointer items-center gap-3 border-t border-border text-left font-semibold';

/**
 * The phone's menu: a bottom sheet that first shows what the row leaves out (the
 * exact dates, the tags, an untitled post's slug), then the actions as 52 px rows.
 */
export function RowSheet({ row, actions }: Readonly<{ row: RowView; actions: RowActions }>) {
  const [open, setOpen] = useState(false);
  const ToggleIcon = row.status === 'draft' ? Upload : Undo2;
  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <Sheet open={open} onOpenChange={(next) => setOpen(next && actions.pending ? false : next)}>
      <SheetTrigger
        className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-lg text-muted-foreground aria-disabled:cursor-default aria-disabled:opacity-50"
        aria-label={row.actionsLabel}
        data-row-menu={row.id}
        {...pendingProps(actions.pending)}
      >
        <MoreVertical className="size-4" aria-hidden />
      </SheetTrigger>
      <SheetContent side="bottom" showCloseButton={false} className="gap-0 rounded-t-[18px] px-4 pt-2 pb-6">
        <div className="mx-auto mt-1 mb-3 h-1.25 w-10 rounded-full bg-muted-foreground/50" aria-hidden />
        <SheetTitle className="text-[1.0625rem] font-bold text-foreground">
          {row.untitled === null ? (
            row.title
          ) : (
            <>
              <span className="sr-only">Untitled: </span>
              {row.untitled.text}
            </>
          )}
        </SheetTitle>
        <div className="mt-1 grid gap-0.5 text-[0.84375rem] text-muted-foreground">
          {row.untitled !== null && <p>{row.slug}</p>}
          <p className={row.status === 'draft' ? 'font-semibold text-draft-text' : 'font-semibold text-published-text'}>
            {row.status === 'draft' ? 'Draft' : 'Published'}
          </p>
          <ExactDate label="Updated" date={row.updated} />
          <ExactDate label="Created" date={row.created} />
          <ExactDate label="First published" date={row.published} />
        </div>
        {row.tags.length > 0 && (
          <ul className="my-1 flex flex-wrap" role="list" aria-label="Tags">
            {row.tags.map((tag) => (
              <li key={tag.href}>
                <Link className="inline-flex min-h-11 min-w-11 items-center px-2 text-sm text-foreground" href={tag.href} onClick={() => setOpen(false)}>
                  {tag.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2">
          {row.viewHref !== null && (
            <a className={`${sheetAction} text-foreground no-underline`} href={row.viewHref} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" aria-hidden />
              View on site
            </a>
          )}
          <button className={`${sheetAction} text-foreground`} type="button" onClick={choose(actions.onToggle)}>
            <ToggleIcon className="size-4" aria-hidden />
            {toggleLabel[row.status]}
          </button>
          <button className={`${sheetAction} text-destructive`} type="button" onClick={choose(actions.onDelete)}>
            <Trash2 className="size-4" aria-hidden />
            Delete
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
