'use client';

import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import type { SortChoiceView } from '../list/rows.ts';

function Arrow({ arrow }: Readonly<{ arrow: SortChoiceView['arrow'] }>) {
  if (arrow === null) return null;
  const Icon = arrow === 'down' ? ArrowDown : ArrowUp;
  return <Icon className="size-4" aria-hidden />;
}

/**
 * The phone's sort control (design.md §4, §7): a button showing the current sort in
 * short, named in full, that opens the eight choices in a bottom sheet. Each choice
 * is a link, so the address holds the sort; choosing one closes the sheet.
 */
export function SortSheet({ choices }: Readonly<{ choices: SortChoiceView[] }>) {
  const [open, setOpen] = useState(false);
  const current = choices.find((choice) => choice.current) ?? choices[0];
  if (current === undefined) return null;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-muted px-3 text-sm font-semibold text-foreground lg:@min-[47.5rem]/main:hidden"
        aria-label={`Sort: ${current.label}`}
      >
        {current.short}
        <Arrow arrow={current.arrow} />
      </SheetTrigger>
      <SheetContent side="bottom" showCloseButton={false} className="rounded-t-[18px] px-4 pt-2 pb-6">
        <div className="mx-auto mt-1 mb-2 h-1.25 w-10 rounded-full bg-muted-foreground/50" aria-hidden />
        <SheetTitle className="text-[1.0625rem] font-bold text-foreground">Sort by</SheetTitle>
        <ul role="list">
          {choices.map((choice) => (
            <li key={choice.href} className="border-t border-border">
              <Link
                className="flex min-h-12.5 items-center justify-between text-[0.9375rem] text-foreground no-underline"
                href={choice.href}
                aria-current={choice.current ? 'true' : undefined}
                onClick={() => {
                  setOpen(false);
                }}
              >
                {choice.label}
                {choice.current && <Check className="size-4 text-primary" aria-hidden />}
              </Link>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
