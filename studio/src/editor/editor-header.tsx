'use client';

import { ChevronLeft, Undo2, Upload } from 'lucide-react';
import { useState, type RefObject } from 'react';
import { Button } from '../components/ui/button.tsx';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '../components/ui/sheet.tsx';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useListAddress } from '../app/list-address.tsx';
import { GuardedLink } from '../app/navigation-guard.tsx';
import { PostDetails, type DetailsProps } from './post-details.tsx';

type Publication = 'publish' | 'unpublish';

/** A filled Save that can't be pressed looks inactive, not a faded orange (improve-studio-editor-usability design.md §12). */
const inactiveWhenDisabled = 'disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100';

interface EditorHeaderProps {
  isNew: boolean;
  published: boolean;
  /** The save note: Saved, Saving… or Unsaved changes; none for a new post with nothing typed. */
  note: string | null;
  saveLabel: string;
  canSave: boolean;
  onSave: () => void;
  canAsk: boolean;
  onAsk: (kind: Publication, from: 'header' | 'status') => void;
  /** Publish or Unpublish in the laptop header. */
  publicationButton: RefObject<HTMLButtonElement | null>;
  /** Publish or Unpublish in the phone's status row. */
  statusPublicationButton: RefObject<HTMLButtonElement | null>;
  detailsButton: RefObject<HTMLButtonElement | null>;
  sheetOpen: boolean;
  onSheetOpenChange: (open: boolean) => void;
  sheetTitle: RefObject<HTMLHeadingElement | null>;
  /** Where the sheet's focus starts: its title, or a field a refused save points at. */
  sheetInitialFocus: () => HTMLElement | null;
  /** The post's name, the Details sheet's title. */
  name: string;
  details: DetailsProps;
}

/**
 * The editor's header (add-studio-post-editor design.md §11): on a laptop Posts, the h1, the
 * save note, Publish or Unpublish and Save; on a phone Posts, Details and Save, then a status
 * row with the status, the note and Publish or Unpublish (improve-studio-editor-usability
 * design.md §2). Details opens the bottom sheet with the post's details.
 */
export function EditorHeader({
  isNew,
  published,
  note,
  saveLabel,
  canSave,
  onSave,
  canAsk,
  onAsk,
  publicationButton,
  statusPublicationButton,
  detailsButton,
  sheetOpen,
  onSheetOpenChange,
  sheetTitle,
  sheetInitialFocus,
  name,
  details,
}: Readonly<EditorHeaderProps>) {
  const listHref = useListAddress();
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background">
      <div className="flex min-h-13 flex-wrap items-center gap-x-1 px-1 lg:@min-[52rem]/editor:h-16 lg:@min-[52rem]/editor:flex-nowrap lg:@min-[52rem]/editor:gap-4 lg:@min-[52rem]/editor:px-12">
        <GuardedLink
          href={listHref}
          className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-medium text-foreground no-underline lg:@min-[52rem]/editor:min-h-0 lg:@min-[52rem]/editor:px-0 lg:@min-[52rem]/editor:text-sm lg:@min-[52rem]/editor:text-muted-foreground"
        >
          <ChevronLeft className="size-5 lg:@min-[52rem]/editor:size-4" aria-hidden />
          Posts
        </GuardedLink>
        <h1 className="sr-only lg:@min-[52rem]/editor:not-sr-only lg:@min-[52rem]/editor:text-lg lg:@min-[52rem]/editor:font-bold">
          {isNew ? 'New post' : 'Edit post'}
        </h1>
        <span className="flex-1" />
        {/* Laptop: the save note, Save and the publication action. A published post's main action is Save. */}
        <div className="hidden items-center gap-2 lg:@min-[52rem]/editor:flex">
          {/* A polite status, always present so each change of the note is announced. */}
          <span role="status" className="mr-2 inline-flex items-center gap-1.5 text-meta whitespace-nowrap text-muted-foreground">
            {note === 'Unsaved changes' && <span className="size-1.75 rounded-full bg-draft-dot" aria-hidden />}
            {note}
          </span>
          {/* Save is always last, so it never changes place (improve-studio-editor-usability
              design.md §1); the orange fill marks the main action: a draft's Publish, a published post's Save. */}
          <Button
            ref={publicationButton}
            variant={published ? 'outline' : 'default'}
            size="lg"
            className="px-3.5 font-semibold"
            disabled={!canAsk}
            onClick={() => onAsk(published ? 'unpublish' : 'publish', 'header')}
          >
            {published ? 'Unpublish' : 'Publish'}
          </Button>
          <Button
            variant={published ? 'default' : 'outline'}
            size="lg"
            className={`min-w-18 px-3.5 font-semibold ${published ? inactiveWhenDisabled : ''}`}
            disabled={!canSave}
            onClick={onSave}
          >
            {saveLabel}
          </Button>
        </div>
        {/* Phone: the details sheet and Save, the action that matters most here. */}
        <div className="ml-auto flex items-center gap-1 lg:@min-[52rem]/editor:hidden">
          <Sheet open={sheetOpen} onOpenChange={onSheetOpenChange}>
            <SheetTrigger ref={detailsButton} className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 font-semibold text-foreground">
              Details
            </SheetTrigger>
            <SheetContent side="bottom" showCloseButton={false} initialFocus={sheetInitialFocus} className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-sheet px-4 pt-2 pb-6 [overflow-wrap:anywhere]">
              <div className="mx-auto mt-1 mb-3 h-1.25 w-10 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden />
              <SheetTitle ref={sheetTitle} tabIndex={-1} className="mb-4 text-sheet-title font-bold text-foreground outline-none">{name}</SheetTitle>
              <PostDetails {...details} touch />
            </SheetContent>
          </Sheet>
          <Button className={`h-11 min-w-18 rounded-xl px-4 text-base font-semibold ${inactiveWhenDisabled}`} disabled={!canSave} onClick={onSave}>
            {saveLabel}
          </Button>
        </div>
      </div>
      {/* Phone: the status row under the bar, with the action that changes the status. */}
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 pr-1 pl-4 text-sm lg:@min-[52rem]/editor:hidden">
        <span className={`font-semibold ${published ? 'text-published-text' : 'text-draft-text'}`}>{published ? 'Published' : 'Draft'}</span>
        <span className="flex gap-2 text-meta text-muted-foreground">
          {note !== null && <span aria-hidden>·</span>}
          <span role="status">{note}</span>
        </span>
        <button
          ref={statusPublicationButton}
          type="button"
          className={`ml-auto inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 font-semibold disabled:cursor-default disabled:opacity-50 ${published ? 'text-foreground' : 'text-primary'}`}
          disabled={!canAsk}
          onClick={() => onAsk(published ? 'unpublish' : 'publish', 'status')}
        >
          {published ? <Undo2 className="size-4" aria-hidden /> : <Upload className="size-4" aria-hidden />}
          {published ? 'Unpublish' : 'Publish'}
        </button>
      </div>
    </header>
  );
}

/** The dialog's button: the action, or Save and the action when something is unsaved. */
function confirmLabel(kind: 'publish' | 'unpublish', needsSave: boolean): string {
  if (needsSave) return `Save and ${kind}`;
  return kind === 'publish' ? 'Publish' : 'Unpublish';
}

interface PublicationDialogProps {
  asking: Publication | null;
  onClose: () => void;
  /** The post in a sentence: `"Plans"` or `the post from 27 December 2026`. */
  name: string;
  /** Something is unsaved, or the post is new: the action saves first. */
  needsSave: boolean;
  /** Where focus goes after Cancel or Escape. */
  returnFocusTo: () => HTMLElement | null;
  onConfirm: (kind: Publication) => void;
}

/** The confirmation of Publish and Unpublish, worded as the list's (polish-studio-list design.md §2). */
export function PublicationDialog({ asking, onClose, name, needsSave, returnFocusTo, onConfirm }: Readonly<PublicationDialogProps>) {
  // The action the dialog was opened for, kept while it closes, so it never reads "Publish"
  // for a moment after an Unpublish (improve-studio-editor-usability design.md §12).
  const [shown, setShown] = useState<{ kind: Publication; needsSave: boolean }>({ kind: 'publish', needsSave: false });
  if (asking !== null && (asking !== shown.kind || needsSave !== shown.needsSave)) setShown({ kind: asking, needsSave });
  const kind = asking ?? shown.kind;
  // Kept too: a save that ends while the dialog closes would otherwise turn "Save and publish" into "Publish" (code review).
  const saveFirst = asking === null ? shown.needsSave : needsSave;
  return (
    <AlertDialog open={asking !== null} onOpenChange={(open) => !open && onClose()}>
      {/* Cancel and Escape return focus to what opened the dialog: the laptop header's button,
          or the phone's status row button. */}
      {/* A 200-character title with no space wraps instead of widening the dialog (third code review). */}
      <AlertDialogContent finalFocus={() => returnFocusTo() ?? true} className="[overflow-wrap:anywhere]">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {kind === 'unpublish' ? 'Unpublish' : 'Publish'} {name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {kind === 'unpublish' ? 'It will leave the public site. You can publish it again later.' : 'It will appear on the public site.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* Cancel is focused first, so Enter never confirms by habit, as in the list. */}
          <AlertDialogCancel className="max-lg:h-11 max-lg:px-4">Cancel</AlertDialogCancel>
          <Button
            className="max-lg:h-11 max-lg:px-4"
            onClick={() => onConfirm(kind)}
          >
            {confirmLabel(kind, saveFirst)}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface LeaveDialogProps {
  open: boolean;
  onClose: () => void;
  /** The post in a sentence: `"Plans"` or `the post from 27 December 2026`. */
  name: string;
  onLeave: () => void;
  returnFocusTo: () => HTMLElement | null;
  /** The confirm's words: "Leave" for a link, "Sign out" for Sign out (add-owner-login design.md §10). */
  confirmLabel: string;
}

/** Asked before a studio link leaves unsaved changes (add-studio-post-editor design.md §7). */
export function LeaveDialog({ open, onClose, name, onLeave, returnFocusTo, confirmLabel }: Readonly<LeaveDialogProps>) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent finalFocus={() => returnFocusTo() ?? true} className="[overflow-wrap:anywhere]">
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>Your changes to {name} will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* Cancel is focused first: staying is the safe answer. */}
          <AlertDialogCancel className="max-lg:h-11 max-lg:px-4">Cancel</AlertDialogCancel>
          <Button className="max-lg:h-11 max-lg:px-4" onClick={onLeave}>
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
