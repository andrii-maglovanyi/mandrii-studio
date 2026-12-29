'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { DateView, HeaderView, RowView, SortableColumn } from '../list/rows.ts';
import { RowMenu, RowSheet, type RowActions } from './row-menu.tsx';
import { TagLinks } from './tag-links.tsx';

const statusWords = { draft: 'Draft', published: 'Published' } as const;

/** The status in words, on a soft tint with a coloured dot: never colour alone. */
function StatusBadge({ status }: Readonly<{ status: RowView['status'] }>) {
  const tint = status === 'draft' ? 'bg-draft text-draft-foreground' : 'bg-published text-published-foreground';
  const dot = status === 'draft' ? 'bg-draft-dot' : 'bg-published-dot';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.25 py-0.5 text-[0.8125rem] font-semibold ${tint}`}>
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {statusWords[status]}
    </span>
  );
}

/** The title, or an untitled post's date in italics and muted, announced as untitled. */
function TitleText({ row, className = '' }: Readonly<{ row: RowView; className?: string }>) {
  if (row.untitled === null) {
    return (
      <span className={`font-semibold ${className}`} title={row.title ?? undefined}>
        {row.title}
      </span>
    );
  }
  return (
    <span className={`font-semibold text-muted-foreground italic ${className}`}>
      <span className="sr-only">Untitled: </span>
      <time dateTime={row.untitled.iso}>{row.untitled.text}</time>
    </span>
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

const columns: readonly { key: SortableColumn | 'status'; label: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'status', label: 'Status' },
  { key: 'updatedAt', label: 'Updated' },
  { key: 'createdAt', label: 'Created' },
  { key: 'publishedAt', label: 'Published' },
];

const ariaSort = { asc: 'ascending', desc: 'descending' } as const;

function SortIcon({ sorted }: Readonly<{ sorted: HeaderView['sorted'] }>) {
  if (sorted === null) return <ChevronsUpDown className="size-3.5 opacity-50" aria-hidden />;
  const Icon = sorted === 'desc' ? ArrowDown : ArrowUp;
  return <Icon className="size-3.5 text-primary" aria-hidden />;
}

const headCell = 'h-9 px-3 text-[0.8125rem] font-semibold text-muted-foreground';

export interface PostListProps {
  rows: RowView[];
  headers: Record<SortableColumn, HeaderView>;
}

/**
 * The posts: a table from 1024 px, compact rows below it (design.md §7). Both come
 * from the same rows; the one not in use is display: none, so it is out of the
 * accessibility tree. A client component for the row actions to come.
 */
export function PostList({ rows, headers }: Readonly<PostListProps>) {
  // The actions come with publishing and deleting (design.md §6).
  const actionsFor = (): RowActions => ({ onToggle: () => undefined, onDelete: () => undefined, pending: false });
  return (
    <>
      <div className="hidden lg:block">
        <Table className="table-fixed">
          <TableHeader className="[&_tr]:border-0">
            <TableRow className="hover:bg-transparent">
              {columns.map(({ key, label }) => {
                if (key === 'status') {
                  return (
                    <TableHead key={key} className={`w-30 bg-muted ${headCell}`}>
                      {label}
                    </TableHead>
                  );
                }
                const view = headers[key];
                return (
                  <TableHead
                    key={key}
                    className={`bg-muted ${headCell} ${key === 'title' ? 'rounded-l-[10px]' : 'w-28'} ${view.sorted === null ? '' : 'text-foreground'}`}
                    aria-sort={view.sorted === null ? undefined : ariaSort[view.sorted]}
                  >
                    <Link className="inline-flex items-center gap-1 text-inherit no-underline" href={view.href}>
                      {label}
                      <SortIcon sorted={view.sorted} />
                    </Link>
                  </TableHead>
                );
              })}
              <TableHead className={`w-12 rounded-r-[10px] bg-muted ${headCell}`}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id} className="h-17 border-border hover:bg-transparent">
                <TableCell className="px-3">
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <TitleText row={row} className="truncate" />
                    {row.untitled !== null && <span className="truncate text-[0.8125rem] text-muted-foreground">{row.slug}</span>}
                  </div>
                  {/* Kept when empty, so every row has the same two lines. */}
                  <div className="mt-1 h-5">
                    <TagLinks tags={row.tags} />
                  </div>
                </TableCell>
                <TableCell className="px-3">
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell className="px-3 text-muted-foreground">
                  <DateText date={row.updated} />
                </TableCell>
                <TableCell className="px-3 text-muted-foreground">
                  <DateText date={row.created} />
                </TableCell>
                <TableCell className="px-3 text-muted-foreground">
                  {row.published === null ? 'Not published' : <DateText date={row.published} />}
                </TableCell>
                <TableCell className="px-2 text-right">
                  <RowMenu row={row} actions={actionsFor()} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="lg:hidden" role="list" aria-label="Posts">
        {rows.map((row) => (
          <li key={row.id} className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-b border-border py-3.5">
            <TitleText row={row} className="line-clamp-2 wrap-anywhere" />
            <div className="col-start-2 row-span-2 row-start-1 self-center">
              <RowSheet row={row} actions={actionsFor()} />
            </div>
            <div className="col-start-1 text-sm text-muted-foreground">
              <PhoneStatus status={row.status} /> · <span>
                {row.sorted.label}
                {row.sorted.date !== null && (
                  <>
                    {' '}
                    <DateText date={row.sorted.date} />
                  </>
                )}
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
    <span className={`inline-flex items-center gap-1.5 font-semibold ${colour}`}>
      <span className={`size-1.75 rounded-full ${dot}`} aria-hidden />
      {statusWords[status]}
    </span>
  );
}
