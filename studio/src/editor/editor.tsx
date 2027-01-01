'use client';

import type { Post, PostChanges } from '@mandrii/api-client';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { createDraft, publishFromEditor, savePost, unpublishFromEditor } from '../app/actions.ts';
import { formatDate, untitledDate } from '../format/date.ts';
import { FieldProblem, problemProps } from './field-problem.tsx';
import { MarkdownToolbar, runCommand, shortcutCommands } from './markdown-toolbar.tsx';
import { Tabs } from '@base-ui/react/tabs';
import { EditorHeader, LeaveDialog, PublicationDialog } from './editor-header.tsx';
import { useNavigationGuard } from '../app/navigation-guard.tsx';
import { resumeLeaveRequest, type LeaveRequest } from '../app/leave-request.ts';
import { PostDetails } from './post-details.tsx';
import { PreviewLoader } from './preview-loader.tsx';
import { slugProblem, titleValue } from './rules.ts';
import { prepareSave, type Problems, type Values } from './prepare-save.ts';
import { publicationFailureToasts, signedOutToast, type ToastMessage } from './publication-toasts.ts';
import { readPending, type Caret, type Pending } from './pending.ts';
import { followsTitle } from './slug-follow.ts';
import { slugify } from '@mandrii/slug';
import { ToastProvider, ToastViewport, useToastManager } from '@/components/ui/toast';
import type { SaveOutcome, SavePart } from '../app/actions.ts';
import type { EditorPublication } from '../api/posts.ts';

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
function valuesOf(post: Post | null): Values {
  return { title: post?.title ?? '', body: post?.body ?? '', slug: post?.slug ?? '', tags: post?.tags.map((tag) => tag.name) ?? [] };
}

/** The same tags in any order: the API keeps them as a set (third code review). */
function sameTags(a: readonly string[], b: readonly string[]): boolean {
  const order = (x: string, y: string) => x.localeCompare(y);
  const sorted = [...b].sort(order);
  return a.length === b.length && [...a].sort(order).every((tag, i) => tag === sorted[i]);
}

/**
 * The fields that differ from the saved post, in the API's terms (design.md §1, §3): what a
 * save sends, and what "Unsaved changes" means. A published post's slug can't change, so it
 * is never one of them (third code review).
 */
function changesOf(values: Values, saved: Values, slugFrozen: boolean): PostChanges {
  return {
    ...(titleValue(values.title) !== titleValue(saved.title) && { title: titleValue(values.title) }),
    ...(!slugFrozen && values.slug !== saved.slug && { slug: values.slug }),
    ...(values.body !== saved.body && { body: values.body }),
  };
}

function isUnsaved(values: Values, saved: Values, slugFrozen: boolean): boolean {
  return Object.keys(changesOf(values, saved, slugFrozen)).length > 0 || !sameTags(values.tags, saved.tags);
}

/** Where the first save leaves a message for the new post's editor, which replaces it. */
const pendingToastKey = 'studio:pending-toast';


/** The fields in the order the owner meets them, for focusing the first with a problem. */
const problemOrder = ['title', 'body', 'slug', 'tags'] as const;

/** The message for a field the API refused, if the browser's checks ever let one through. */
const refused = "This can't be saved as it is.";

/** What a failed part of a save means for the owner: field problems, or a toast. */
function failureOf(part: SavePart, what: 'post' | 'tags'): { problems: Problems; toast?: ToastMessage } {
  if (part.ok) return { problems: {} };
  switch (part.reason) {
    case 'invalid':
      return { problems: Object.fromEntries(part.fields.map((field) => [field, refused])) };
    case 'slug-taken':
      return { problems: { slug: 'Another post uses this slug.' } };
    case 'tag-name-taken':
      return { problems: { tags: 'A tag with this name exists in another form. Use its exact name.' } };
    case 'gone':
      return { problems: {}, toast: { type: 'info', title: 'This post no longer exists.' } };
    case 'signed-out':
      return { problems: {}, toast: signedOutToast };
    case 'failed':
      return { problems: {}, toast: { type: 'error', title: what === 'post' ? "Couldn't save the post. Try again." : "Couldn't save the tags. Try again." } };
  }
}

/**
 * The slug after a title change while it follows (design.md §9): the title's slug. When the
 * title gives none, an existing draft keeps its slug and a new post's preview clears, so the
 * field never shows a slug the API won't be asked for.
 */
function followedSlug(current: string, title: string, isNew: boolean): string {
  const followed = slugify(title);
  return followed !== '' || isNew ? followed : current;
}

function slugHintFor(following: boolean, isNew: boolean, slug: string, published: boolean): string | undefined {
  if (published) return 'Unpublish to change the slug.';
  if (!following) return undefined;
  if (!isNew) return 'Follows the title until you edit it.';
  return slug === '' ? 'A date slug is chosen when you first save.' : "Set when you first save. A number is added if it's taken.";
}

/**
 * What a save's outcome means for the editor: the values that are saved now, per part
 * (tags as the API stores them: "go" joins an existing "Go"), the fields' problems, and
 * the toasts, one for a post that is gone rather than one per part.
 */
function readOutcome(outcome: SaveOutcome, sent: Values, changes: PostChanges) {
  const saved: Partial<Values> = {};
  // Only the fields that were sent are saved now: a frozen slug wasn't.
  if (outcome.change !== 'unchanged' && outcome.change.ok) {
    for (const field of ['title', 'body', 'slug'] as const) if (field in changes) saved[field] = sent[field];
  }
  if (outcome.tags !== 'unchanged' && outcome.tags.ok) saved.tags = outcome.post?.tags.map((tag) => tag.name) ?? sent.tags;
  const failures = [
    ...(outcome.change === 'unchanged' ? [] : [failureOf(outcome.change, 'post')]),
    ...(outcome.tags === 'unchanged' ? [] : [failureOf(outcome.tags, 'tags')]),
  ];
  const problems = Object.assign({}, ...failures.map((failure) => failure.problems)) as Problems;
  const toastList = failures.flatMap((failure) => (failure.toast === undefined ? [] : [failure.toast]));
  const toasts = toastList.filter((toast, index) => toastList.findIndex((other) => other.title === toast.title) === index);
  return { saved, problems, toasts };
}


/** A new post was created but its tags weren't; with Publish, it wasn't published either. */
function tagsFailedToast(tags: readonly string[], publishAfter: boolean): ToastMessage {
  const names = tags.join(', ');
  return {
    type: 'error',
    title: publishAfter
      ? `Saved as a draft, not published: its tags didn’t save (${names}). Add them again, then publish.`
      : `Saved the post, but not its tags: ${names}. Add them again.`,
  };
}

/** The API's post ids are UUIDs: an address is built only from one (add-owner-login design.md §11). */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The post's page title, as its route's metadata gives it. */
function pageTitleOf(post: Post): string {
  const title = post.title ?? `Post from ${formatDate(untitledDate(post))}`;
  return `${title} · Mandrii Studio`;
}

/** The post in sentences: `"Plans"`, or for an untitled one `the post from 27 December 2026`. */
function nameOf(title: string, post: Post | null): string {
  if (title !== '') return `"${title}"`;
  const date = post === null ? new Date().toISOString() : untitledDate(post);
  return `the post from ${formatDate(date)}`;
}

/** A Server Action call that never answered (the network dropped, the studio restarted): a failed save. */
const notSent: SaveOutcome = { post: null, change: { ok: false, reason: 'failed' }, tags: 'unchanged' };

/** How a publication change went: its toast and, once done, the post as the API has it (null when it couldn't be read). */
type PublicationOutcome = { toast: ToastMessage; done: false } | { toast: ToastMessage; done: true; post: Post | null };

/** Publishes or unpublishes, as the list's row actions do, and says how it went. */
async function publication(kind: 'publish' | 'unpublish', id: string, name: string, handoff = false): Promise<PublicationOutcome> {
  const result = await (kind === 'publish' ? publishFromEditor(id, handoff) : unpublishFromEditor(id, handoff)).catch((): EditorPublication => ({ ok: false }));
  const did = kind === 'publish' ? 'Published' : 'Unpublished';
  if (result.ok && result.post !== null) return { done: true, post: result.post, toast: { type: 'success', title: `${did} ${name}.` } };
  // Done, but the post as the API has it couldn't be read (improve-studio-editor-usability design.md §8).
  if (result.ok) return { done: true, post: null, toast: { type: 'info', title: `${did} ${name}, but its details couldn't be refreshed. Reload to update them.` } };
  if (result.reason === 'gone') return { done: false, toast: { type: 'info', title: 'This post no longer exists.' } };
  if (result.reason === 'signed-out') return { done: false, toast: signedOutToast };
  return { done: false, toast: { type: 'error', title: `Couldn't ${kind} ${name}. Try again.` } };
}

/** The post after a publication change the API's post couldn't be read for: only its status is known. */
function withStatus(post: Post, kind: 'publish' | 'unpublish'): Post {
  return { ...post, status: kind === 'publish' ? 'published' : 'draft' };
}

/** The editor with its own toasts: their manager needs the provider above it. */
export function Editor(props: Readonly<EditorProps>) {
  return (
    <ToastProvider>
      <EditorView {...props} />
      <ToastViewport />
    </ToastProvider>
  );
}

function EditorView({ post, now }: Readonly<EditorProps>) {
  const toasts = useToastManager();
  const titleProblemId = useId();
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const bodyProblemId = useId();
  const [problems, setProblems] = useState<Problems>({});
  const [values, setValues] = useState(() => valuesOf(post));
  // The name typed in the tag field and not yet added: Save adds it first (improve-studio-editor-usability design.md §3).
  const [tagDraft, setTagDraft] = useState('');
  // What the API holds: the typed values are compared with it, so "Unsaved changes" means
  // a real difference, not a key pressed (design.md §1).
  const [saved, setSaved] = useState(() => valuesOf(post));
  const [savedPost, setSavedPost] = useState(post);
  const [saving, setSaving] = useState(false);
  // A publication change in flight: Publish or Unpublish can't be asked for again, and the
  // slug stays as it is, since a published post's slug can't change (second code review).
  const [publishing, setPublishing] = useState(false);
  const { title, body, slug, tags } = values;
  // Editing a field clears its problem: it is checked again on the next save.
  function edit(field: 'title' | 'body' | 'slug', next: string) {
    setValues((current) => ({ ...current, [field]: next }));
    setProblems(({ [field]: _cleared, ...rest }) => rest);
  }
  // The slug follows the title until the owner edits it (design.md §9): a new post's always
  // at first, a draft's when it is still the slug its title (or creation day) gave.
  const [following, setFollowing] = useState(() => post === null || followsTitle(post));
  function setTitle(next: string) {
    edit('title', next);
    if (following && !publishing) setValues((current) => ({ ...current, slug: followedSlug(current.slug, next, savedPost === null) }));
  }
  const setBody = (next: string) => edit('body', next);
  // Set while a format problem found in the browser shows: each edit then checks the slug again
  // instead of clearing the problem; the API's "taken" never sets it (improve-studio-editor-usability design.md §6).
  const [slugLive, setSlugLive] = useState(false);
  function setSlug(next: string) {
    setFollowing(false);
    if (!slugLive) {
      edit('slug', next);
      return;
    }
    // A slug that won't be sent (a new post's empty one: the API makes it) has no problem (code review).
    const sent = changesOf({ ...values, slug: next }, saved, savedPost?.status === 'published').slug !== undefined;
    const problem = sent ? slugProblem(next) : null;
    setValues((current) => ({ ...current, slug: next }));
    setProblems(({ slug: _old, ...rest }) => (problem === null ? rest : { ...rest, slug: problem }));
    setSlugLive(problem !== null);
  }
  /**
   * The slug is checked only when it is sent: a new post's followed slug is only a preview,
   * which the API makes, an empty one is left to the API too, and a published post's is frozen.
   */
  function slugSent(current: Values): boolean {
    return changesOf(current, saved, savedPost?.status === 'published').slug !== undefined && !(savedPost === null && following);
  }
  /** Focus left the slug field: a slug that will be sent is checked, in the browser only. */
  function checkSlugFormat() {
    if (!slugSent(values)) return;
    const problem = slugProblem(slug);
    if (problem === null) return;
    setProblems((current) => ({ ...current, slug: problem }));
    setSlugLive(true);
  }
  const slugHint = slugHintFor(following, savedPost === null, slug, savedPost?.status === 'published');
  const router = useRouter();
  // False once this editor is gone, so a first save that ends afterwards doesn't navigate.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A post kept in place changed the address with replaceState, and Next keeps /posts/new's tree
  // in that history entry: Back would bring a blank new post back at the post's address, whose
  // save would create a second post (second code review). Load the address's own route instead.
  useEffect(() => {
    if (post === null && window.location.pathname !== '/posts/new') window.location.reload();
  }, [post]);
  // A name typed in the tag field and not added is a change too: Save adds it (improve-studio-editor-usability design.md §3).
  const tagTyped = tagDraft.trim() !== '';
  const unsaved = isUnsaved(values, saved, savedPost?.status === 'published') || tagTyped;
  // A new post can be saved once anything is typed; nothing is stored before (design.md §2).
  const hasContent = title !== '' || body !== '' || slug !== '' || tags.length > 0 || tagTyped;
  const savable = !saving && (savedPost === null ? hasContent : unsaved);
  // Not while a publication runs: its own save is the only one then (code review).
  const canSave = savable && !publishing;
  // A new post kept in place after a refused step (add-owner-login design.md §11): its first
  // success hands over to the post's own route, as a first save does.
  const [adopted, setAdopted] = useState(false);
  // While a new post is created the fields can't change: the editor of the new post replaces this
  // one. The same for that first success after a post was kept in place, a publication included,
  // since its route then shows the post as the API has it (second code review).
  const creating = (saving && (savedPost === null || adopted)) || (publishing && adopted);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The sheet opens on its title, not in the slug field, which would bring up the keyboard.
  const sheetTitle = useRef<HTMLHeadingElement>(null);
  const published = savedPost?.status === 'published';
  const at = new Date(now);
  const name = savedPost === null ? 'New post' : (savedPost.title ?? `Post from ${formatDate(untitledDate(savedPost))}`);
  function setTags(next: string[]) {
    setValues((current) => ({ ...current, tags: next }));
    setProblems(({ tags: _cleared, ...rest }) => rest);
  }
  function changeTagDraft(next: string) {
    setTagDraft(next);
    setProblems(({ tags: _cleared, ...rest }) => rest);
  }
  function setTagsProblem(problem: string | undefined) {
    setProblems(({ tags: _cleared, ...rest }) => (problem === undefined ? rest : { ...rest, tags: problem }));
  }
  // A refused save moves focus to its first field with a problem, so the owner sees it and a
  // screen reader reads its message (code review). On a phone the slug and tags are in the
  // Details sheet, which opens at that field.
  const detailsColumn = useRef<HTMLElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<keyof Problems | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  function problemField(field: keyof Problems): HTMLElement | null {
    if (field === 'title') return titleField.current;
    if (field === 'body') return bodyField.current;
    const column = detailsColumn.current;
    const scope = column !== null && column.getClientRects().length > 0 ? column : document.querySelector('[role="dialog"]');
    return scope?.querySelector<HTMLElement>(`[data-field="${field}"]`) ?? null;
  }
  function showProblems(found: Problems) {
    setProblems(found);
    const field = problemOrder.find((name) => found[name] !== undefined);
    if (field === undefined) return;
    pendingFocus.current = field;
    if (field === 'title' || field === 'body') setTab('write');
    else if (detailsColumn.current?.getClientRects().length === 0) setSheetOpen(true);
    setFocusRequest((count) => count + 1);
  }
  useEffect(() => {
    const field = pendingFocus.current;
    if (focusRequest === 0 || field === null) return;
    // Still null while the sheet opens: its initialFocus below takes it then.
    const target = problemField(field);
    if (target === null) return;
    pendingFocus.current = null;
    target.focus();
  }, [focusRequest]);
  /** The sheet opens at a field with a problem when a save asked for it, else at its title. */
  function sheetInitialFocus(): HTMLElement | null {
    const field = pendingFocus.current;
    const target = field === null ? null : problemField(field);
    if (target === null) return sheetTitle.current;
    pendingFocus.current = null;
    return target;
  }

  const details = { post: savedPost, now: at, slug, onSlugChange: setSlug, onSlugBlur: checkSlugFormat, slugProblem: problems.slug, slugHint, slugReadOnly: savedPost?.status === 'published' || creating || publishing, tags, onTagsChange: setTags, tagsProblem: problems.tags, onTagsProblem: setTagsProblem, tagDraft, onTagDraftChange: changeTagDraft, tagsReadOnly: creating };

  /**
   * The typed tag added and the fields checked, on what this render holds (nothing reads state
   * right after setting it; improve-studio-editor-usability design.md §3). The values to save,
   * or null when a problem is shown instead.
   */
  function prepare(): Values | null {
    const prepared = prepareSave(values, tagDraft, { checkSlug: slugSent(values) });
    setTagDraft(prepared.tagDraft);
    if (prepared.values !== values) setValues(prepared.values);
    showProblems(prepared.problems);
    setSlugLive(prepared.problems.slug !== undefined);
    return Object.keys(prepared.problems).length > 0 ? null : prepared.values;
  }

  /**
   * Saves what differs from the saved post (design.md §3). The values sent become the
   * saved ones for each part that succeeded, so typing during the save stays unsaved.
   * `before`: the save runs before Publish or Unpublish, whose toast then says what wasn't done.
   */
  async function save(before?: 'publish' | 'unpublish'): Promise<boolean> {
    if (saving || (publishing && before === undefined)) return false;
    if (!savable) return !unsaved && savedPost !== null;
    const sent = prepare();
    if (sent === null) return false;
    const changes = changesOf(sent, saved, savedPost?.status === 'published');
    if (savedPost === null) {
      await create(sent, before === 'publish');
      return false;
    }
    const tagsChanged = !sameTags(sent.tags, saved.tags);
    // Only a typed duplicate was unsaved, and preparing dropped it: nothing to send (code review).
    if (Object.keys(changes).length === 0 && !tagsChanged) return true;
    return saveChanges(savedPost, sent, changes, tagsChanged, before);
  }
  /** Sends an existing post's changes, then its tags, and shows how it went. True when all of it saved. */
  async function saveChanges(savedPost: Post, sent: Values, changes: PostChanges, tagsChanged: boolean, before?: 'publish' | 'unpublish'): Promise<boolean> {
    setSaving(true);
    let handedOver = false;
    try {
      const outcome = await savePost({ id: savedPost.id, changes, ...(tagsChanged && { tags: sent.tags }), ...(adopted && { handoff: true }) }).catch(() => notSent);
      const result = readOutcome(outcome, sent, changes);
      handedOver = adopted && before === undefined && handOverSave(savedPost.id, outcome, sent);
      if (handedOver) return true;
      setSaved((current) => ({ ...current, ...result.saved }));
      // The API took part of it: the session works again, whatever else failed (third code review).
      if (Object.keys(result.saved).length > 0) closeSignedOut();
      const { tags: storedTags } = result.saved;
      if (storedTags !== undefined) setValues((current) => (sameTags(current.tags, sent.tags) ? { ...current, tags: storedTags } : current));
      if (outcome.post !== null) setSavedPost(outcome.post);
      showProblems(result.problems);
      showSaveToasts(before === undefined ? result.toasts : publicationFailureToasts(before, result.problems, result.toasts));
      return Object.keys(result.problems).length === 0 && result.toasts.length === 0;
    } finally {
      // Handed over: saving stays on until the post's route replaces this editor.
      if (!handedOver) setSaving(false);
    }
  }
  /**
   * A post kept in place, and the API took part of this save: its route opens, with what the
   * save has to say. Tags that didn't save are named, as after a first save: the route shows
   * the post as the API has it.
   */
  function handOverSave(id: string, outcome: SaveOutcome, sent: Values): boolean {
    if (outcome.post === null) return false;
    const tagsFailed = outcome.tags !== 'unchanged' && !outcome.tags.ok;
    // Tags refused as signed out: the route couldn't be read either, so the editor keeps them, as the first time.
    if (outcome.tags !== 'unchanged' && !outcome.tags.ok && outcome.tags.reason === 'signed-out') return false;
    // Saving stays on until the route opens, so a Sign out that waited is handled here, as after a first creation.
    const openPost = () => handOver(id, tagsFailed ? [tagsFailedToast(sent.tags, false)] : []);
    if (!handOverHeld(tagsFailed, openPost)) openPost();
    return true;
  }
  /**
   * The first-save handoff (add-studio-post-editor design.md §2): the toasts, the cursor and the
   * scroll go to sessionStorage for the post's own editor, which then replaces this one.
   */
  function handOver(id: string, pending: readonly ToastMessage[]) {
    if (!mounted.current) return;
    sessionStorage.setItem(pendingToastKey, JSON.stringify({ postId: id, toasts: pending, caret: caretOf(), scrollY: window.scrollY }));
    // No history entry: Back goes to wherever the owner was before /posts/new.
    router.replace(`/posts/${id}`, { scroll: false });
  }
  /**
   * Keeps a created post in place when a later step was refused as signed out (design.md §11):
   * its stored fields count as saved, only what the API didn't take stays unsaved, and the
   * address and the page title become the post's without rendering its route.
   */
  function adoptCreated(created: Post, tagsSaved: boolean) {
    const stored = { title: created.title ?? '', body: created.body, slug: created.slug, tags: created.tags.map((tag) => tag.name) };
    setSavedPost(created);
    setSaved(stored);
    setValues((current) => ({ ...current, title: stored.title, body: stored.body, slug: stored.slug, ...(tagsSaved && { tags: stored.tags }) }));
    setFollowing(followsTitle(created));
    setAdopted(true);
    document.title = pageTitleOf(created);
    // Next keeps usePathname in step with the native history API, without rendering the route.
    if (uuid.test(created.id)) window.history.replaceState(null, '', `/posts/${created.id}`);
    else router.replace(`/posts/${created.id}`, { scroll: false });
    setSaving(false);
  }
  // The signed-out toast: one at a time, each refusal closing it and adding it again so it is
  // announced as the newest; the next action the API accepts closes it (design.md §11).
  const signedOutId = useRef<string | null>(null);
  function closeSignedOut() {
    if (signedOutId.current !== null) toasts.close(signedOutId.current);
    signedOutId.current = null;
  }
  function showToast(toast: ToastMessage): string {
    if (toast.signedOut === true) closeSignedOut();
    const id = toasts.add({
      type: toast.type,
      title: toast.title,
      ...(toast.link !== undefined && { data: { link: toast.link } }),
      ...(toast.type === 'error' && { timeout: 0, priority: 'high' as const }),
    });
    if (toast.signedOut === true) signedOutId.current = id;
    else if (toast.type === 'success') closeSignedOut();
    return id;
  }
  // The latest save's failure, which stays until dismissed: the next save closes it, so
  // "Saved" never sits beside "Couldn't save" (third code review).
  const saveFailure = useRef<string | null>(null);
  function showSaveToasts(list: readonly ToastMessage[]) {
    if (saveFailure.current !== null) toasts.close(saveFailure.current);
    saveFailure.current = null;
    // A save the API took: the session works again.
    if (list.length === 0) closeSignedOut();
    for (const toast of list) {
      const id = showToast(toast);
      if (toast.type === 'error') saveFailure.current = id;
    }
  }
  /** The first save: create the draft, then open its editor in place of /posts/new. */
  async function create(sent: Values, publishAfter: boolean) {
    setSaving(true);
    const outcome = await createDraft({
      title: titleValue(sent.title),
      body: sent.body,
      ...(!following && sent.slug !== '' && { slug: sent.slug }),
      tags: sent.tags,
    }).catch(() => notSent);
    if (outcome.post !== null) {
      await created(outcome.post, outcome.tags, sent, publishAfter);
      return;
    }
    setSaving(false);
    if (outcome.change !== 'unchanged') {
      const failure = failureOf(outcome.change, 'post');
      showProblems(failure.problems);
      const toastsShown = failure.toast === undefined ? [] : [failure.toast];
      showSaveToasts(publishAfter ? publicationFailureToasts('publish', failure.problems, toastsShown) : toastsShown);
    }
  }

  /** The first save made the post: hand over to its editor, with what the save has to say. */
  async function created(post: Post, tags: SaveOutcome['tags'], sent: Values, publishAfter: boolean) {
    // The tags failed after the post was created: its editor, which replaces this one, says so.
    const tagsFailed = tags !== 'unchanged' && !tags.ok;
    // Refused as signed out: the post stays here, its route would only lead to sign-in (design.md §11).
    if (tagsFailed && tags.reason === 'signed-out') {
      keepInPlace(post, false);
      return;
    }
    const pending = tagsFailed ? [tagsFailedToast(sent.tags, publishAfter)] : [];
    // A failed save publishes nothing, the tags included (specs/studio-editor "Publish and unpublish from the editor").
    if (publishAfter && !tagsFailed) {
      const published = await publication('publish', post.id, nameOf(sent.title, post));
      if (published.toast.signedOut === true) {
        keepInPlace(post, true);
        return;
      }
      pending.push(published.toast);
    }
    // The editor was left meanwhile (browser Back, which can't be stopped): don't pull the owner back.
    if (!mounted.current) return;
    sessionStorage.setItem(pendingToastKey, JSON.stringify({ postId: post.id, toasts: pending, caret: caretOf(), scrollY: window.scrollY }));
    // No history entry: Back goes to wherever the owner was before /posts/new. Saving
    // stays on until the new page replaces this one, which takes back the cursor and the scroll.
    const openPost = () => router.replace(`/posts/${post.id}`, { scroll: false });
    if (!handOverHeld(tagsFailed, openPost)) openPost();
  }

  /** A created post kept in place, with the signed-out toast; a Sign out that waited then asks or goes on. */
  function keepInPlace(post: Post, tagsSaved: boolean) {
    if (!mounted.current) return;
    adoptCreated(post, tagsSaved);
    showSaveToasts([signedOutToast]);
    handOverHeld(!tagsSaved, () => undefined);
  }

  /**
   * A Sign out waited for a first creation whose post was made (design.md §10): with nothing
   * left unsaved the studio signs out instead of opening the post; tags that didn't save ask
   * first, and Cancel then opens the post as usual. False when no request waited.
   */
  function handOverHeld(tagsFailed: boolean, openPost: () => void): boolean {
    const held = heldLink.current;
    if (held === null) return false;
    heldLink.current = null;
    if (!tagsFailed) {
      setLeaveCheck(null);
      resumeLeaveRequest(held.request, router);
      return true;
    }
    afterCancel.current = openPost;
    askToLeave(held);
    return true;
  }

  /** The field with focus and its selection, for the new post's editor to take back. */
  function caretOf(): Caret | undefined {
    const field = document.activeElement;
    if (field === titleField.current && titleField.current !== null) return { field: 'title', start: titleField.current.selectionStart ?? 0, end: titleField.current.selectionEnd ?? 0 };
    if (field === bodyField.current && bodyField.current !== null) return { field: 'body', start: bodyField.current.selectionStart, end: bodyField.current.selectionEnd };
    return undefined;
  }
  function restoreCaret({ caret, scrollY }: Pending) {
    const field = caret?.field === 'title' ? titleField.current : bodyField.current;
    if (caret !== undefined && field !== null) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(caret.start, caret.end);
    }
    if (scrollY !== undefined) window.scrollTo(0, scrollY);
  }
  // A message left by the first save of this post (above), shown once.
  const showPending = useEffectEvent(() => {
    const pending = sessionStorage.getItem(pendingToastKey);
    if (pending === null) return;
    sessionStorage.removeItem(pendingToastKey);
    const left = readPending(pending, savedPost?.id);
    for (const toast of left.toasts) showToast(toast);
    restoreCaret(left);
  });
  useEffect(() => showPending(), []);

  const [asking, setAsking] = useState<'publish' | 'unpublish' | null>(null);
  const askedFrom = useRef<'header' | 'status'>('header');
  const publicationButton = useRef<HTMLButtonElement>(null);
  const statusPublicationButton = useRef<HTMLButtonElement>(null);
  const detailsButton = useRef<HTMLButtonElement>(null);
  /** Publish or Unpublish pressed: the fields are checked first, and a problem opens no dialog (design.md §3). */
  function ask(kind: 'publish' | 'unpublish', from: 'header' | 'status') {
    if (prepare() === null) return;
    askedFrom.current = from;
    setAsking(kind);
  }

  /** Confirmed in the dialog: save first when anything is unsaved, then publish or unpublish. */
  // Set while a publication runs, so a second Confirm during the dialog's close starts none (code review).
  const publicationRunning = useRef(false);
  async function confirmPublication(kind: 'publish' | 'unpublish') {
    if (publicationRunning.current) return;
    publicationRunning.current = true;
    // From here to the end, the save before the publication included, the slug can't change
    // (third code review): the post may be published with what was sent.
    setPublishing(true);
    try {
      await publishAfterSave(kind);
    } finally {
      publicationRunning.current = false;
      setPublishing(false);
    }
  }
  async function publishAfterSave(kind: 'publish' | 'unpublish') {
    if (savedPost === null) {
      await save('publish');
      return;
    }
    if (!(await save(kind))) return;
    const name = nameOf(values.title, savedPost);
    const outcome = await publication(kind, savedPost.id, name, adopted);
    // A post kept in place: once published or unpublished, its route opens with the toast.
    if (adopted && outcome.done) {
      handOver(savedPost.id, [outcome.toast]);
      return;
    }
    // The API took it: the session works again, also when the post couldn't be read after (second code review).
    if (outcome.done) closeSignedOut();
    showToast(outcome.toast);
    if (!outcome.done) return;
    setSavedPost((current) => (current === null ? current : (outcome.post ?? withStatus(current, kind))));
    if (kind === 'publish') setFollowing(false);
  }

  // The rows that stay under the header need its height, which grows when larger text wraps
  // it on a phone (WCAG 1.4.4): measured, and kept as --editor-header on <main>.
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const main = mainRef.current;
    const header = main?.querySelector('header');
    if (!main || !header) return;
    const observer = new ResizeObserver(() => main.style.setProperty('--editor-header', `${String(header.getBoundingClientRect().height)}px`));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // Unsaved changes: the studio's links ask first, and the browser asks before a reload,
  // close or another address (design.md §7). Back can't be asked about (§8).
  const setLeaveCheck = useNavigationGuard();
  const [leaving, setLeaving] = useState<{ request: LeaveRequest; from: HTMLElement | null } | null>(null);
  // What Cancel goes on with: a first creation a Sign out waited for still opens its post's editor.
  const afterCancel = useRef<(() => void) | null>(null);
  /** Opens the leave dialog for a request, focus going back to what asked. */
  function askToLeave(held: { request: LeaveRequest; from: HTMLElement | null }) {
    leaveFrom.current = held.from;
    setLeaving(held);
  }
  // The link that asked, for focus after the dialog: `leaving` is cleared before it closes.
  const leaveFrom = useRef<HTMLElement | null>(null);
  // While a new post is created, links do nothing until its editor opens (third code review),
  // and a Sign out waits for the creation, which then handles it (add-owner-login design.md §10).
  // While an existing post saves, the first request waits for the save and later ones do nothing
  // (improve-studio-editor-usability design.md §5). A link needs no hold while a publication
  // changes: Next's router waits for a running Server Action before it navigates
  // (e2e/editor-leave.test.ts). A Sign out would not wait, so it is held then too.
  const heldLink = useRef<{ request: LeaveRequest; from: HTMLElement | null } | null>(null);
  const guarded = unsaved || saving || publishing;
  useEffect(() => {
    if (!guarded) return;
    setLeaveCheck((request, from) => {
      if (creating) {
        if (request.kind === 'action') heldLink.current ??= { request, from };
        return false;
      }
      if (saving || (publishing && request.kind === 'action')) {
        heldLink.current ??= { request, from };
        return false;
      }
      if (!unsaved) return true;
      leaveFrom.current = from;
      setLeaving({ request, from });
      return false;
    });
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      setLeaveCheck(null);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [guarded, creating, saving, publishing, unsaved, setLeaveCheck]);
  // The save or publication a request waited for has ended: go on when nothing is unsaved, else ask as usual.
  const askWaiting = useEffectEvent((held: { request: LeaveRequest; from: HTMLElement | null }) => askToLeave(held));
  useEffect(() => {
    const held = heldLink.current;
    if (saving || publishing || held === null) return;
    heldLink.current = null;
    if (unsaved) {
      askWaiting(held);
      return;
    }
    setLeaveCheck(null);
    resumeLeaveRequest(held.request, router);
  }, [saving, publishing, unsaved, router, setLeaveCheck]);

  // The latest save, for the keyboard shortcut registered once below.
  // Nothing while a dialog is open: it owns the keyboard, and its own button saves (third code review).
  const saveFromKeyboard = useEffectEvent(() => {
    if (asking === null && leaving === null) void save();
  });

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
    <main ref={mainRef} className="@container/editor flex min-h-dvh w-full min-w-0 flex-col">
      <EditorHeader
        isNew={savedPost === null}
        published={published}
        note={note}
        saveLabel={saveLabel}
        canSave={canSave}
        onSave={() => void save()}
        canAsk={!saving && !publishing && (savedPost !== null || hasContent)}
        onAsk={ask}
        publicationButton={publicationButton}
        statusPublicationButton={statusPublicationButton}
        detailsButton={detailsButton}
        sheetOpen={sheetOpen}
        onSheetOpenChange={setSheetOpen}
        sheetTitle={sheetTitle}
        sheetInitialFocus={sheetInitialFocus}
        name={name}
        details={details}
      />
      <LeaveDialog
        open={leaving !== null}
        confirmLabel={leaving?.request.kind === 'action' ? 'Sign out' : 'Leave'}
        onClose={() => {
          setLeaving(null);
          const next = afterCancel.current;
          afterCancel.current = null;
          next?.();
        }}
        name={nameOf(title, savedPost)}
        returnFocusTo={() => leaveFrom.current}
        onLeave={() => {
          const request = leaving?.request ?? { kind: 'navigate', href: '/' };
          afterCancel.current = null;
          setLeaveCheck(null);
          setLeaving(null);
          resumeLeaveRequest(request, router);
        }}
      />
      <PublicationDialog
        asking={asking}
        onClose={() => setAsking(null)}
        name={nameOf(title, savedPost)}
        needsSave={savedPost === null || unsaved}
        // A save refused by its own checks has moved focus to the field with the problem: keep it there.
        returnFocusTo={() => {
          const active = document.activeElement;
          if (active instanceof HTMLElement && active.getAttribute('aria-invalid') === 'true') return active;
          return askedFrom.current === 'status' ? statusPublicationButton.current : publicationButton.current;
        }}
        onConfirm={(kind) => {
          // Only while it asks: the closing dialog still takes a click, and the publication may
          // have ended by then (CI, 2027-01-01).
          if (asking === null) return;
          setAsking(null);
          void confirmPublication(kind);
        }}
      />
      <div className="flex-1 lg:@min-[52rem]/editor:grid lg:@min-[52rem]/editor:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="mx-auto w-full max-w-208 px-4 pt-1 pb-12 lg:@min-[52rem]/editor:px-12 lg:@min-[52rem]/editor:pt-6">
          {/* Write and Preview switch the whole post (design.md §6). On a laptop the row holds the
              toolbar too and stays under the header; on a phone the toolbar has its own row. */}
          <Tabs.Root value={tab} onValueChange={(value: unknown) => setTab(value === 'preview' ? 'preview' : 'write')}>
            <div className="-mx-4 mb-3 flex h-11 items-center border-b border-border bg-background px-2 lg:@min-[52rem]/editor:sticky lg:@min-[52rem]/editor:top-[var(--editor-header,calc(4rem+1px))] lg:@min-[52rem]/editor:z-[5] lg:@min-[52rem]/editor:mx-0 lg:@min-[52rem]/editor:mb-5 lg:@min-[52rem]/editor:px-0">
              <Tabs.List activateOnFocus className="flex h-full gap-2 lg:@min-[52rem]/editor:gap-4">
                {(['write', 'preview'] as const).map((value) => (
                  <Tabs.Tab
                    key={value}
                    value={value}
                    className="-mb-px inline-flex h-full cursor-pointer items-center border-b-2 border-transparent px-2 font-medium text-muted-foreground aria-selected:border-accent-fill aria-selected:font-semibold aria-selected:text-foreground lg:@min-[52rem]/editor:px-1"
                  >
                    {value === 'write' ? 'Write' : 'Preview'}
                  </Tabs.Tab>
                ))}
              </Tabs.List>
              {tab === 'write' && (
                <div className="ml-auto hidden lg:@min-[52rem]/editor:block">
                  <MarkdownToolbar body={bodyField} onFallback={setBody} className="gap-0.5" buttonClassName="size-8" separated />
                </div>
              )}
            </div>
            {/* Kept mounted, so the text keeps its cursor and the browser's undo history. */}
            <Tabs.Panel value="write" keepMounted>
            <input
              ref={titleField}
              aria-label="Title"
              placeholder="Title (optional)"
              className="w-full min-w-0 rounded-md bg-transparent py-1 text-2xl/tight font-bold tracking-tight placeholder:font-semibold placeholder:text-muted-foreground lg:@min-[52rem]/editor:text-3xl/tight"
              value={title}
              readOnly={creating}
              {...problemProps(problems.title, titleProblemId)}
              onChange={(event) => setTitle(event.target.value)}
            />
            <FieldProblem problem={problems.title} id={titleProblemId} />
            {/* Phone: the toolbar has a row of its own, eight equal 44 px buttons, sticky under the header. */}
            <div className="sticky top-[var(--editor-header,calc(5rem+1px))] z-[5] -mx-4 mt-2 border-b border-border bg-background px-2 lg:@min-[52rem]/editor:hidden">
              <MarkdownToolbar body={bodyField} onFallback={setBody} className="grid grid-cols-8" buttonClassName="h-11 w-full" />
            </div>
            <textarea
              ref={bodyField}
              aria-label="Body"
              placeholder="Write in Markdown…"
              className="mt-4 block min-h-96 w-full resize-none rounded-md bg-transparent text-base/7 [field-sizing:content] placeholder:text-muted-foreground"
              value={body}
              readOnly={creating}
              {...problemProps(problems.body, bodyProblemId)}
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={(event) => {
                // Cmd/Ctrl+B, I and K format the body, as their buttons do.
                const command = shortcutCommands[event.key.toLowerCase()];
                if (command === undefined || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
                event.preventDefault();
                runCommand(event.currentTarget, command, setBody);
              }}
            />
            <FieldProblem problem={problems.body} id={bodyProblemId} />
            </Tabs.Panel>
            <Tabs.Panel value="preview">
              {tab === 'preview' && <PreviewLoader title={title} body={body} tags={tags} publishedAt={savedPost?.publishedAt ?? null} published={published} />}
            </Tabs.Panel>
          </Tabs.Root>
        </div>
        <aside ref={detailsColumn} aria-label="Post details" className="hidden border-l border-border px-6 py-8 lg:@min-[52rem]/editor:block">
          <PostDetails {...details} />
        </aside>
      </div>
    </main>
  );
}
