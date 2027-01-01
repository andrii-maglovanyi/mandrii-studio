'use client';

import Link from 'next/link';
import { startTransition, useActionState, useEffect, useRef, useSyncExternalStore } from 'react';
import { finishSignIn, type LinkOutcome } from '../actions.ts';

/** Where the tab keeps the token, so a reload on the way back from Mail still signs in (design.md §9). */
const storageKey = 'sign-in-link';
const tokenShape = /^[A-Za-z0-9_-]{43}$/;

let read: string | null | undefined;

/**
 * The link's token, read once per page load: from the fragment, which is then kept for the tab
 * and taken out of the address, or from what was kept before a reload. Null when there is none
 * of the right shape. The server never sees the fragment.
 */
function readToken(): string | null {
  if (read !== undefined) return read;
  const fromHash = location.hash.slice(1);
  if (fromHash !== '') {
    history.replaceState(history.state, '', location.pathname + location.search);
    if (tokenShape.test(fromHash)) sessionStorage.setItem(storageKey, fromHash);
    else sessionStorage.removeItem(storageKey);
  }
  const kept = sessionStorage.getItem(storageKey);
  read = kept !== null && tokenShape.test(kept) ? kept : null;
  if (read === null) sessionStorage.removeItem(storageKey);
  return read;
}

const noSubscription = () => () => undefined;

type State = { kind: 'ready'; failed: boolean } | { kind: 'expired' };

/**
 * Whether an action's rejection is Next's redirect, which Next follows itself. Next has no public
 * check for it on the client; its digest starts with NEXT_REDIRECT (next/dist/client/components/redirect-error).
 */
function isRedirect(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT;');
}

/**
 * Presses "Sign in". The kept token is taken out first and put back only when the press can be
 * tried again, so it is gone after a success (the action then opens the list) and after a 400.
 */
async function press(_previous: State, token: string): Promise<State> {
  sessionStorage.removeItem(storageKey);
  const outcome = await finishSignIn(token).catch((error: unknown): LinkOutcome | 'signed-in' => (isRedirect(error) ? 'signed-in' : { kind: 'failed' }));
  // After a success the action redirects: Next opens the list, and the token stays forgotten.
  if (outcome === 'signed-in') return { kind: 'ready', failed: false };
  if (outcome.kind === 'expired') return { kind: 'expired' };
  sessionStorage.setItem(storageKey, token);
  return { kind: 'ready', failed: true };
}

export function LinkForm() {
  // Undefined while the server renders and before hydration: the button stays disabled.
  const token = useSyncExternalStore(noSubscription, readToken, () => undefined);
  const [state, dispatch, pending] = useActionState(press, { kind: 'ready', failed: false });
  const pressed = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const expiredHeading = useRef<HTMLHeadingElement>(null);
  const expired = token === null || state.kind === 'expired';

  // Every outcome places focus (design.md §9).
  useEffect(() => {
    pressed.current = false;
    if (state.kind === 'ready' && state.failed) button.current?.focus();
  }, [state]);
  useEffect(() => {
    if (expired) expiredHeading.current?.focus();
  }, [expired]);

  if (expired) {
    return (
      <>
        <Mark />
        <h1 ref={expiredHeading} tabIndex={-1} className="mt-6 text-2xl/tight font-bold tracking-tight outline-none">
          Link expired
        </h1>
        <p className="mt-1.5 text-muted-foreground">This sign-in link has expired or was already used.</p>
        <Link href="/sign-in" className="mt-6 inline-block font-semibold text-primary no-underline hover:underline">
          Get a new link
        </Link>
      </>
    );
  }

  // One request at a time: a press while one runs does nothing.
  function signIn() {
    if (typeof token !== 'string' || pressed.current || pending) return;
    const kept = token;
    pressed.current = true;
    startTransition(() => dispatch(kept));
  }

  const failed = state.kind === 'ready' && state.failed && !pending;
  return (
    <>
      <Mark />
      <h1 className="mt-6 text-2xl/tight font-bold tracking-tight">Finish signing in</h1>
      <p className="mt-1.5 text-muted-foreground">Sign in to this browser on this device.</p>
      {/* Disabled until the token is read; while signing in, aria-disabled, so it keeps focus. */}
      <button
        ref={button}
        type="button"
        disabled={token === undefined}
        aria-disabled={pending ? true : undefined}
        onClick={signIn}
        className="mt-6 h-11 w-full cursor-pointer rounded-lg bg-accent-fill font-semibold text-accent-fill-foreground hover:bg-accent-fill/90 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-progress aria-disabled:opacity-80"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
      <p role="status" className={`text-sm text-destructive ${failed ? 'mt-3' : ''}`}>
        {failed && "Couldn't sign in. Try again."}
        {pending && <span className="sr-only">Signing in…</span>}
      </p>
    </>
  );
}

function Mark() {
  return (
    <div className="grid size-9 place-items-center rounded-tile bg-ink font-extrabold text-ink-foreground" role="img" aria-label="Mandrii Studio">
      M
    </div>
  );
}
