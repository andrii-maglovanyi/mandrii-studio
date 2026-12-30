'use client';

import type { Post } from '@mandrii/api-client';
import { ChevronLeft, Upload, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { savePost } from '../app/actions.ts';
import { Button } from '../components/ui/button.tsx';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '../components/ui/sheet.tsx';
import { formatDate, untitledDate } from '../format/date.ts';
import { PostDetails } from './post-details.tsx';
import { titleValue } from './rules.ts';

interface EditorProps {
  /** The saved post, or null on /posts/new. */
  post: Post | null;
  /** The server's time, ISO, so relative dates match the first render. */
  now: string;
}

/**
 * The post editor (add-studio-post-editor design.md §1, §11). The page's <main> is a named
 * container: the laptop layout (header, writing column, details column) needs a 1024 px
 * window and a content area of at least 52 rem (34 for the writing, 18 for the details);
 * otherwise one column with a Details sheet.
 */
/** What the owner can change, as the fields hold it: an empty title is no title. */
interface Values {
  title: string;
  body: string;
  slug: string;
  tags: string[];
}

function valuesOf(post: Post | null): Values {
  return { title: post?.title ?? '', body: post?.body ?? '', slug: post?.slug ?? '', tags: post?.tags.map((tag) => tag.name) ?? [] };
}

function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, i) => tag === b[i]);
}

/** The fields that differ from the saved post, in the API's terms (design.md §1, §3). */
function changesOf(values: Values, saved: Values) {
  return {
    ...(titleValue(values.title) !== titleValue(saved.title) && { title: titleValue(values.title) }),
    ...(values.slug !== saved.slug && { slug: values.slug }),
    ...(values.body !== saved.body && { body: values.body }),
  };
}

function isUnsaved(values: Values, saved: Values): boolean {
  return Object.keys(changesOf(values, saved)).length > 0 || !sameTags(values.tags, saved.tags);
}

export function Editor({ post, now }: Readonly<EditorProps>) {
  const [values, setValues] = useState(() => valuesOf(post));
  // What the API holds: the typed values are compared with it, so "Unsaved changes" means
  // a real difference, not a key pressed (design.md §1).
  const [saved, setSaved] = useState(() => valuesOf(post));
  const [savedPost, setSavedPost] = useState(post);
  const [saving, setSaving] = useState(false);
  const { title, body, slug, tags } = values;
  const setTitle = (next: string) => setValues((current) => ({ ...current, title: next }));
  const setBody = (next: string) => setValues((current) => ({ ...current, body: next }));
  const setSlug = (next: string) => setValues((current) => ({ ...current, slug: next }));
  const unsaved = isUnsaved(values, saved);
  const canSave = savedPost !== null && unsaved && !saving;
  const [sheetOpen, setSheetOpen] = useState(false);
  // The sheet opens on its title, not in the slug field, which would bring up the keyboard.
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  const published = savedPost?.status === 'published';
  const at = new Date(now);
  const name = savedPost === null ? 'New post' : (savedPost.title ?? `Post from ${formatDate(untitledDate(savedPost))}`);
  const details = { post: savedPost, now: at, slug, onSlugChange: setSlug, tags };

  /**
   * Saves what differs from the saved post (design.md §3). The values sent become the
   * saved ones for each part that succeeded, so typing during the save stays unsaved.
   */
  async function save() {
    if (!canSave) return;
    const sent = values;
    const tagsChanged = !sameTags(sent.tags, saved.tags);
    setSaving(true);
    try {
      const outcome = await savePost({ id: savedPost.id, changes: changesOf(sent, saved), ...(tagsChanged && { tags: sent.tags }) });
      const changeSaved = outcome.change !== 'unchanged' && outcome.change.ok;
      const tagsSaved = outcome.tags !== 'unchanged' && outcome.tags.ok;
      setSaved((current) => ({
        ...current,
        ...(changeSaved && { title: sent.title, body: sent.body, slug: sent.slug }),
        ...(tagsSaved && { tags: sent.tags }),
      }));
      if (outcome.post !== null) setSavedPost(outcome.post);
    } finally {
      setSaving(false);
    }
  }
  // The latest save, for the keyboard shortcut registered once below.
  const saveFromKeyboard = useEffectEvent(() => void save());

  // Cmd/Ctrl+S saves from any field, instead of the browser's save dialog.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      saveFromKeyboard();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  let note: string | null = null;
  if (saving) note = 'Saving…';
  else if (unsaved) note = 'Unsaved changes';
  else if (savedPost !== null) note = 'Saved';
  const saveLabel = saving ? 'Saving…' : 'Save';

  // `wide:` below is the laptop layout: both conditions at once (design.md §11).
  return (
    <main className="@container/editor flex min-h-dvh w-full min-w-0 flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-background">
        <div className="flex h-13 items-center gap-1 px-1 lg:@min-[52rem]/editor:h-16 lg:@min-[52rem]/editor:gap-4 lg:@min-[52rem]/editor:px-12">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-medium text-foreground no-underline lg:@min-[52rem]/editor:min-h-0 lg:@min-[52rem]/editor:px-0 lg:@min-[52rem]/editor:text-sm lg:@min-[52rem]/editor:text-muted-foreground"
          >
            <ChevronLeft className="size-5 lg:@min-[52rem]/editor:size-4" aria-hidden />
            Posts
          </Link>
          <h1 className="sr-only lg:@min-[52rem]/editor:not-sr-only lg:@min-[52rem]/editor:text-lg lg:@min-[52rem]/editor:font-bold">
            {post === null ? 'New post' : 'Edit post'}
          </h1>
          <span className="flex-1" />
          {/* Laptop: the save note, Save and the publication action. A published post's main action is Save. */}
          <div className="hidden items-center gap-2 lg:@min-[52rem]/editor:flex">
            {note !== null && (
              <span className="mr-2 inline-flex items-center gap-1.5 text-meta whitespace-nowrap text-muted-foreground">
                {note === 'Unsaved changes' && <span className="size-1.75 rounded-full bg-draft-dot" aria-hidden />}
                {note}
              </span>
            )}
            {published ? (
              <>
                <Button variant="outline" size="lg" className="px-3.5 font-semibold">
                  Unpublish
                </Button>
                <Button size="lg" className="min-w-18 px-3.5 font-semibold" disabled={!canSave} onClick={() => void save()}>
                  {saveLabel}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="lg" className="min-w-18 px-3.5 font-semibold" disabled={!canSave} onClick={() => void save()}>
                  {saveLabel}
                </Button>
                <Button size="lg" className="px-3.5 font-semibold">
                  Publish
                </Button>
              </>
            )}
          </div>
          {/* Phone: the details sheet and Save, the action that matters most here. */}
          <div className="flex items-center gap-1 lg:@min-[52rem]/editor:hidden">
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
              <SheetTrigger className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 font-semibold text-foreground">
                Details
              </SheetTrigger>
              <SheetContent side="bottom" showCloseButton={false} initialFocus={sheetTitle} className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-sheet px-4 pt-2 pb-6">
                <div className="mx-auto mt-1 mb-3 h-1.25 w-10 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden />
                <SheetTitle ref={sheetTitle} tabIndex={-1} className="mb-4 text-sheet-title font-bold text-foreground outline-none">{name}</SheetTitle>
                <PostDetails {...details} />
                <button className="mt-6 flex min-h-13 w-full cursor-pointer items-center gap-3 border-t border-border text-left font-semibold text-foreground" type="button">
                  {published ? <Undo2 className="size-4 text-primary" aria-hidden /> : <Upload className="size-4 text-primary" aria-hidden />}
                  {published ? 'Unpublish' : 'Publish'}
                </button>
              </SheetContent>
            </Sheet>
            <Button className="h-11 min-w-18 rounded-xl px-4 text-base font-semibold" disabled={!canSave} onClick={() => void save()}>
              {saveLabel}
            </Button>
          </div>
        </div>
        {/* Phone: the status in words under the bar. */}
        <p className="flex h-7 items-center gap-2 px-4 text-sm lg:@min-[52rem]/editor:hidden">
          <span className={`font-semibold ${published ? 'text-published-text' : 'text-draft-text'}`}>{published ? 'Published' : 'Draft'}</span>
          {note !== null && (
            <span className="flex gap-2 text-meta text-muted-foreground">
              <span aria-hidden>·</span>
              <span>{note}</span>
            </span>
          )}
        </p>
      </header>
      <div className="flex-1 lg:@min-[52rem]/editor:grid lg:@min-[52rem]/editor:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="mx-auto w-full max-w-208 px-4 pt-3 pb-12 lg:@min-[52rem]/editor:px-12 lg:@min-[52rem]/editor:pt-8">
          <input
            aria-label="Title"
            placeholder="Title (optional)"
            className="w-full min-w-0 rounded-md bg-transparent py-1 text-2xl/tight font-bold tracking-tight placeholder:font-semibold placeholder:text-muted-foreground lg:@min-[52rem]/editor:text-3xl/tight"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <textarea
            aria-label="Body"
            placeholder="Write in Markdown…"
            className="mt-4 block min-h-96 w-full resize-none rounded-md bg-transparent text-base/7 [field-sizing:content] placeholder:text-muted-foreground"
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </div>
        <aside aria-label="Post details" className="hidden border-l border-border px-6 py-8 lg:@min-[52rem]/editor:block">
          <PostDetails {...details} />
        </aside>
      </div>
    </main>
  );
}
