'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';
import { startTransition, useEffect, useOptimistic, useRef, useState, type ReactNode } from 'react';
import type { ActionResult } from '../api/posts.ts';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { deletePost, publishPost, unpublishPost } from './actions.ts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToastProvider, ToastViewport, useToastManager } from '@/components/ui/toast';
import { signedOutToast, type ToastMessage } from '../editor/publication-toasts.ts';
import type { DateView, HeaderView, RowView, SortableColumn } from '../list/rows.ts';
import { RowMenu, RowSheet, type RowActions } from './row-menu.tsx';
import { TagLinks } from './tag-links.tsx';

const statusWords = { draft: 'Draft', published: 'Published' } as const;

/** The status in words, on a soft tint with a coloured dot: never colour alone. */
export function StatusBadge({ status }: Readonly<{ status: RowView['status'] }>) {
  const tint = status === 'draft' ? 'bg-draft text-draft-foreground' : 'bg-published text-published-foreground';
  const dot = status === 'draft' ? 'bg-draft-dot' : 'bg-published-dot';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.25 py-0.5 text-meta font-semibold ${tint}`}>
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {statusWords[status]}
    </span>
  );
}

/**
 * The title, or an untitled post's date in italics and muted, announced as untitled: a link
 * to the post's editor, styled as text until hovered (add-studio-post-editor design.md §12).
 * No prefetch: the editor reads the post on every visit, so prefetching would ask the API
 * for every post in view.
 */
function TitleText({ row, className = '' }: Readonly<{ row: RowView; className?: string }>) {
  const link = `rounded-sm no-underline decoration-from-font underline-offset-2 hover:underline ${className}`;
  if (row.untitled === null) {
    return (
      <Link href={`/posts/${row.id}`} prefetch={false} className={`font-semibold text-foreground ${link}`} title={row.title ?? undefined}>
        {row.title}
      </Link>
    );
  }
  return (
    <Link href={`/posts/${row.id}`} prefetch={false} className={`font-semibold text-muted-foreground italic ${link}`}>
      <span className="sr-only">Untitled: </span>
      <time dateTime={row.untitled.iso}>{row.untitled.text}</time>
    </Link>
  );
}

/**
 * A relative date: the exact London time is in its accessible text everywhere, and on
 * hover as an extra (design.md §8). Making each date focusable for a tooltip would bury
 * the keyboard path in 60 tab stops.
 */
function DateText({ date }: Readonly<{ date: DateView }>) {
  return (
    <time dateTime={date.iso} title={date.exact}>
      {date.text}
      <span className="sr-only">, {date.exact}</span>
    </time>
  );
}

/**
 * A row's one date (add-studio-date-column design.md §5): "Updated 2 hours ago" for a
 * draft, "3 days ago" for a published post, whose status already says Published.
 */
function ShownDate({ date }: Readonly<{ date: RowView['date'] }>) {
  return (
    <>
      {date.label !== null && `${date.label} `}
      <DateText date={date} />
    </>
  );
}

const columns: readonly { key: SortableColumn | 'status'; label: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'status', label: 'Status' },
  { key: 'date', label: 'Date' },
];

const ariaSort = { asc: 'ascending', desc: 'descending' } as const;

function SortIcon({ sorted }: Readonly<{ sorted: HeaderView['sorted'] }>) {
  if (sorted === null) return <ChevronsUpDown className="size-3.5 opacity-50" aria-hidden />;
  const Icon = sorted === 'desc' ? ArrowDown : ArrowUp;
  return <Icon className="size-3.5 text-primary" aria-hidden />;
}

/** A header cell: a muted label over the header's one hairline, no band (design.md §3). */
const headCell = 'h-9 border-b border-border px-3 text-meta font-medium text-muted-foreground';
/**
 * A body cell. The hover fill sits on the cells, so the row's ends can round (a row can't
 * have a radius); the row's own fill and divider are off. An open menu keeps the fill.
 */
const bodyCell = 'group-hover:bg-muted group-has-aria-expanded:bg-muted first:rounded-l-tile last:rounded-r-tile';

export interface PostListProps {
  rows: RowView[];
  headers: Record<SortableColumn, HeaderView>;
  /** What to show when no rows are left, rendered by the server. */
  empty: ReactNode;
}

/**
 * The posts: a table from 1024 px, compact rows below it (design.md §7). Both come
 * from the same rows; the one not in use is display: none, so it is out of the
 * accessibility tree. A client component for the row actions to come.
 */
type Change = { type: 'toggle'; id: string } | { type: 'remove'; id: string };

/**
 * The optimistic list. A publish or unpublish swaps in the row's `toggled` view, so its
 * status, date and untitled name change together (add-studio-date-column design.md §10).
 */
function applyChange(rows: RowView[], change: Change): RowView[] {
  if (change.type === 'remove') return rows.filter((row) => row.id !== change.id);
  return rows.map((row) => (row.id === change.id ? { ...row, ...row.toggled, toggled: row.toggled } : row));
}

type FocusTarget = { row: string } | 'heading' | null;
/** A result to show: the key it replaces a toast under, and a row whose own toast it also closes. */
type ResultToast = { post: string; replaces?: string } & ToastMessage;

/** The signed-out toast's key in place of a post's: every refusal shares it. */
const signedOutKey = 'signed-out';

type ConfirmedAction = 'publish' | 'unpublish' | 'delete';

/** What each dialog asks and says changes for the public site (design.md §2). */
const questions = {
  publish: { verb: 'Publish', consequence: 'It will appear on the public site.', variant: 'default' },
  unpublish: { verb: 'Unpublish', consequence: 'It will leave the public site. You can publish it again later.', variant: 'default' },
  delete: { verb: 'Delete', consequence: "This can't be undone.", variant: 'destructive' },
} as const satisfies Record<ConfirmedAction, { verb: string; consequence: string; variant: 'default' | 'destructive' }>;

/** "The post from…" at the start of a sentence. */
function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The visible menu button of a row: the table's or the phone's. */
function menuButtonOf(id: string): HTMLElement | undefined {
  const buttons = document.querySelectorAll<HTMLElement>(`[data-row-menu="${id}"]`);
  return [...buttons].find((button) => button.offsetParent !== null);
}

/**
 * Whether an action's result may move focus: only while focus is still where the action
 * left it (the acting row's menu button, its closing dialog, or nowhere once they have gone) or on
 * the heading an earlier result moved it to. Anything the owner moved to while the action
 * waited, such as another row's dialog, keeps focus.
 */
function focusIsFree(actingRow: string): boolean {
  const active = document.activeElement;
  if (active === null || active === document.body || !active.isConnected) return true;
  if (active instanceof HTMLElement && active.dataset.rowMenu === actingRow) return true;
  // The acting row's own dialog or sheet, still closing (Base UI marks it data-closed).
  if (active.closest('[data-closed]') !== null) return true;
  return active === document.querySelector('main h1');
}

/** Focus a row's menu button, or the page's heading when that row isn't shown (any more). */
function moveFocus(target: Exclude<FocusTarget, null>) {
  const button = target === 'heading' ? undefined : menuButtonOf(target.row);
  if (button === undefined) document.querySelector<HTMLElement>('main h1')?.focus();
  else button.focus();
}

/**
 * The list and its toasts. The provider sits here, around the content, because the content
 * adds the toasts and `useToastManager` only works below the provider (design.md §1).
 */
export function PostList(props: Readonly<PostListProps>) {
  return (
    <ToastProvider>
      <PostListContent {...props} />
      <ToastViewport />
    </ToastProvider>
  );
}

function PostListContent({ rows, headers, empty }: Readonly<PostListProps>) {
  const [shown, change] = useOptimistic(rows, applyChange);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const toasts = useToastManager();
  /** What the dialog asks about: kept while the dialog closes, so its title never goes blank. */
  const [confirming, setConfirming] = useState<{ row: RowView; action: ConfirmedAction } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  /** Set when the dialog closes by confirming: a delete then moves focus itself. */
  const confirmed = useRef(false);

  function ask(row: RowView, action: ConfirmedAction) {
    confirmed.current = false;
    setConfirming({ row, action });
    setDialogOpen(true);
  }

  /** Runs the action the dialog asked about (design.md §2): nothing changes before this. */
  function confirm() {
    if (confirming === null) return;
    const { row, action } = confirming;
    confirmed.current = true;
    setDialogOpen(false);
    if (action === 'publish') {
      run(row, { type: 'toggle', id: row.id }, publishPost, 'publish', 'Published', { row: row.id });
    } else if (action === 'unpublish') {
      run(row, { type: 'toggle', id: row.id }, unpublishPost, 'unpublish', 'Unpublished', { row: row.id });
    } else {
      // Focus goes where the deleted row was: the next row, else the new last one, else the heading.
      const index = shown.findIndex((candidate) => candidate.id === row.id);
      const neighbour = shown[index + 1] ?? shown[index - 1];
      run(row, { type: 'remove', id: row.id }, deletePost, 'delete', 'Deleted', neighbour ? { row: neighbour.id } : 'heading');
    }
  }
  /** Where focus goes once the result has rendered, and the row whose action set it: used after the commit. */
  const focusTarget = useRef<{ to: Exclude<FocusTarget, null>; from: string } | null>(null);
  /**
   * The results' toasts, added after the commit that shows them. Adding one inside the
   * transition would render this component at once, outside it, and move focus too early.
   * A queue: two rows' actions can finish in the same commit.
   */
  const resultToasts = useRef<ResultToast[]>([]);
  /**
   * Each post's current toast, so a new result replaces it (design.md §1). The signed-out toast
   * is kept under one key of its own: one toast for every refusal (add-owner-login design.md §11).
   */
  const toastOfPost = useRef(new Map<string, string>());
  function closeToastOf(key: string) {
    const previous = toastOfPost.current.get(key);
    if (previous !== undefined) toasts.close(previous);
  }

  useEffect(() => {
    if (focusTarget.current !== null) {
      const { to, from } = focusTarget.current;
      if (focusIsFree(from)) moveFocus(to);
      focusTarget.current = null;
    }
    for (const { post, type, title, link, replaces } of resultToasts.current.splice(0)) {
      if (replaces !== undefined) closeToastOf(replaces);
      // The session works again: the signed-out toast has done its job.
      if (type === 'success') closeToastOf(signedOutKey);
      // Closed and added again rather than updated by id: an update keeps the old toast's
      // place in the stack, hidden when it was past the limit; a new one is the newest, and an
      // urgent one is announced again.
      closeToastOf(post);
      const id: string = toasts.add({
        type,
        title,
        ...(link !== undefined && { data: { link } }),
        // A failure stays until dismissed or replaced, and is announced urgently.
        ...(type === 'error' && { timeout: 0, priority: 'high' as const }),
        onRemove: () => {
          if (toastOfPost.current.get(post) === id) toastOfPost.current.delete(post);
        },
      });
      toastOfPost.current.set(post, id);
    }
  });

  /**
   * Runs a row action (design.md §6): the optimistic change at once, the row busy
   * until the API answers, then one toast. When the transition ends React drops
   * the optimistic state: after a success the props are the refreshed list, after a
   * failure the old one, so the row comes back by itself.
   */
  function run(
    row: RowView,
    optimistic: Change,
    action: (id: string) => Promise<ActionResult>,
    verb: string,
    done: string,
    focusOnSuccess: FocusTarget = null,
  ) {
    setPending((ids) => new Set(ids).add(row.id));
    startTransition(async () => {
      change(optimistic);
      // A Server Action can also reject (the studio server unreachable): a failure like any other.
      const result = await action(row.id).catch((): ActionResult => ({ ok: false }));
      startTransition(() => {
        setPending((ids) => {
          const next = new Set(ids);
          next.delete(row.id);
          return next;
        });
        if (result.ok) {
          resultToasts.current.push({ post: row.id, type: 'success', title: `${done} ${row.name}.` });
          focusTarget.current = focusOnSuccess === null ? null : { to: focusOnSuccess, from: row.id };
        } else if (result.reason === 'signed-out') {
          // It replaces the row's own earlier failure (design.md §11, second code review).
          resultToasts.current.push({ post: signedOutKey, ...signedOutToast, replaces: row.id });
          focusTarget.current = { to: { row: row.id }, from: row.id };
        } else if (result.reason === 'gone') {
          resultToasts.current.push({ post: row.id, type: 'info', title: `${capitalised(row.name)} no longer exists.` });
          focusTarget.current = { to: 'heading', from: row.id };
        } else {
          resultToasts.current.push({ post: row.id, type: 'error', title: `Couldn't ${verb} ${row.name}. Try again.` });
          focusTarget.current = { to: { row: row.id }, from: row.id };
        }
      });
    });
  }

  // Every row action asks first (design.md §2).
  const actionsFor = (row: RowView): RowActions => ({
    onToggle: () => ask(row, row.status === 'draft' ? 'publish' : 'unpublish'),
    onDelete: () => ask(row, 'delete'),
    pending: pending.has(row.id),
  });
  const question = confirming === null ? null : questions[confirming.action];

  return (
    <>
      <BusyBar busy={pending.size > 0} />
      <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        {/* Cancel, Escape and a confirmed publish or unpublish send focus back to the row's
            menu, which waits there while the row is busy. A confirmed delete moves focus itself
            once the list has re-rendered. */}
        <AlertDialogContent
          // Never null: null makes Base UI focus an element of its own choosing. A row gone
          // while its dialog was open (a refresh) sends focus to the heading.
          finalFocus={() =>
            confirming === null || (confirmed.current && confirming.action === 'delete')
              ? false
              : (menuButtonOf(confirming.row.id) ?? document.querySelector<HTMLElement>('main h1') ?? false)
          }
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {question?.verb} {confirming?.row.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>{question?.consequence}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* Cancel is focused first in every dialog, so Enter never confirms by habit
                (design.md §2). 44 by 44 px to tap, below 1024 px. */}
            <AlertDialogCancel className="max-lg:h-11 max-lg:px-4">Cancel</AlertDialogCancel>
            <Button className="max-lg:h-11 max-lg:px-4" variant={question?.variant ?? 'default'} onClick={confirm}>
              {question?.verb}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {shown.length === 0 && empty}
      {/* The table from 1024 px when the list is wide enough for it at the current text size
          (39 rem: Title 16, Status 7.5, Date 12.5, the menu 3; add-studio-date-column design.md §6); otherwise the compact
          rows (design.md §4). The threshold is what keeps Title at least 16 rem: a fixed table
          ignores a cell's min-width. The sort button in the toolbar switches the same way. */}
      <div className={shown.length === 0 ? 'hidden' : 'hidden lg:@min-[39rem]/main:block'}>
        {/* Separate borders: collapsed cells can't round their corners. */}
        <Table className="table-fixed border-separate border-spacing-0">
          <TableHeader className="[&_tr]:border-0">
            <TableRow className="hover:bg-transparent">
              {columns.map(({ key, label }) => {
                if (key === 'status') {
                  return (
                    <TableHead key={key} className={`w-30 ${headCell}`}>
                      {label}
                    </TableHead>
                  );
                }
                const view = headers[key];
                return (
                  <TableHead
                    key={key}
                    className={`${headCell} ${key === 'title' ? '' : 'w-50'} ${view.sorted === null ? '' : 'font-semibold text-foreground'}`}
                    aria-sort={view.sorted === null ? undefined : ariaSort[view.sorted]}
                  >
                    <Link className="inline-flex items-center gap-1 text-inherit no-underline pointer-coarse:min-h-11" href={view.href}>
                      {label}
                      <SortIcon sorted={view.sorted} />
                    </Link>
                  </TableHead>
                );
              })}
              <TableHead className={`w-12 ${headCell}`}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          {/* 6 px of air under the header, so a hovered first row never touches its hairline. */}
          <TableBody className="before:table-row before:h-1.5 before:content-['']">
            {shown.map((row) => (
              <TableRow
                key={row.id}
                className={`group h-17 border-0 hover:bg-transparent has-aria-expanded:bg-transparent ${pending.has(row.id) ? 'opacity-55' : ''}`}
                aria-busy={pending.has(row.id) || undefined}
              >
                <TableCell className={`${bodyCell} px-3`}>
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <TitleText row={row} className="truncate" />
                    {row.untitled !== null && (
                      <span className="truncate text-meta text-muted-foreground" title={row.slug}>
                        {row.slug}
                      </span>
                    )}
                  </div>
                  {/* Only with tags: without them the title centres on the row, in line with the
                      other columns. The row's fixed height keeps every row the same. */}
                  {row.tags.length > 0 && (
                    <div className="mt-1 h-6">
                      <TagLinks tags={row.tags} />
                    </div>
                  )}
                </TableCell>
                <TableCell className={`${bodyCell} px-3`}>
                  <StatusBadge status={row.status} />
                </TableCell>
                {/* 12.5 rem wide (w-50): "Updated 59 minutes ago" is 160 px in macOS's font and
                    174 px in DejaVu Sans (Linux, CI); the column leaves 176 px. */}
                <TableCell className={`${bodyCell} px-3 whitespace-nowrap text-muted-foreground`}>
                  <ShownDate date={row.date} />
                </TableCell>
                <TableCell className={`${bodyCell} px-2 text-right`}>
                  <RowMenu row={row} actions={actionsFor(row)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className={shown.length === 0 ? 'hidden' : 'lg:@min-[39rem]/main:hidden'} role="list" aria-label="Posts">
        {shown.map((row) => (
          <li
            key={row.id}
            className={`grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-b border-border py-3.5 ${pending.has(row.id) ? 'opacity-55' : ''}`}
            aria-busy={pending.has(row.id) || undefined}
          >
            <TitleText row={row} className="line-clamp-2 wrap-anywhere" />
            <div className="col-start-2 row-span-2 row-start-1 self-center">
              <RowSheet row={row} actions={actionsFor(row)} />
            </div>
            <div className="col-start-1 text-sm text-muted-foreground">
              <PhoneStatus status={row.status} /> · <span>
                <ShownDate date={row.date} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A phone row's status: the word in its colour, after a dot. */
function PhoneStatus({ status }: Readonly<{ status: RowView['status'] }>) {
  const colour = status === 'draft' ? 'text-draft-text' : 'text-published-text';
  const dot = status === 'draft' ? 'bg-draft-dot' : 'bg-published-dot';
  return (
    // On the text baseline, so it lines up with the date after it; the dot stays centred.
    <span className={`inline-flex items-baseline gap-1.5 font-semibold ${colour}`}>
      <span className={`size-1.75 self-center rounded-full ${dot}`} aria-hidden />
      {statusWords[status]}
    </span>
  );
}

/** A thin bar at the top of the list while an action waits. Always there, so it never moves the list. */
function BusyBar({ busy }: Readonly<{ busy: boolean }>) {
  return <div className={`sticky top-0 z-10 h-0.5 ${busy ? 'animate-pulse bg-primary' : 'bg-transparent'}`} aria-hidden />;
}
