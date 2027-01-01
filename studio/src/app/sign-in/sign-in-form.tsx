'use client';

import { Mail } from 'lucide-react';
import { startTransition, useActionState, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { requestLink } from './actions.ts';

/** The form, or the "sent" state in its place (add-owner-login design.md §9). */
type State =
  | { kind: 'form'; problem?: string; message?: string; focusField: boolean }
  | { kind: 'sent'; email: string };

const invalidEmail = 'Use a full email address, like name@example.com.';
const failed = "Couldn't send the sign-in email. Try again later.";

async function step(_previous: State, payload: FormData | 'edit'): Promise<State> {
  if (payload === 'edit') return { kind: 'form', focusField: true };
  const value = payload.get('email');
  const email = typeof value === 'string' ? value : '';
  const result = await requestLink(email).catch(() => ({ kind: 'failed' }) as const);
  if (result.kind === 'sent') return { kind: 'sent', email };
  if (result.kind === 'invalid-email') return { kind: 'form', problem: invalidEmail, focusField: true };
  return { kind: 'form', message: failed, focusField: true };
}

const noSubscription = () => () => undefined;

/**
 * Until the script runs, the button is disabled, so a submit can't reach the Server Action
 * without the page's handling; `<noscript>` says why.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

export function SignInForm({ note }: Readonly<{ note?: string }>) {
  const [state, dispatch] = useActionState(step, { kind: 'form', focusField: false });
  const [email, setEmail] = useState('');
  const hydrated = useHydrated();
  const field = useRef<HTMLInputElement>(null);
  const sentHeading = useRef<HTMLHeadingElement>(null);
  const regionId = useId();

  // Every outcome places focus, so it never drops to <body> (design.md §9).
  useEffect(() => {
    if (state.kind === 'sent') sentHeading.current?.focus();
    else if (state.focusField) field.current?.focus();
  }, [state]);

  if (state.kind === 'sent') {
    return (
      <>
        <div className="grid size-11 place-items-center rounded-xl bg-muted">
          <Mail className="size-5" aria-hidden />
        </div>
        <h1 ref={sentHeading} tabIndex={-1} className="mt-6 text-2xl/tight font-bold tracking-tight outline-none">
          Check your email
        </h1>
        <p className="mt-1.5 text-muted-foreground [overflow-wrap:anywhere]">
          If <strong className="font-semibold text-foreground">{state.email}</strong> is the studio’s address, a sign-in link is on its way. It
          works once, for 15 minutes.
        </p>
        <p className="mt-2 text-muted-foreground">Open the link on this device, in this browser. It opens a new tab.</p>
        <button
          type="button"
          className="mt-6 cursor-pointer font-semibold text-primary hover:underline"
          onClick={() => startTransition(() => dispatch('edit'))}
        >
          Use a different address
        </button>
      </>
    );
  }

  const problem = state.problem ?? state.message;
  return (
    <>
      <div className="grid size-9 place-items-center rounded-tile bg-ink font-extrabold text-ink-foreground" role="img" aria-label="Mandrii Studio">
        M
      </div>
      <h1 className="mt-6 text-2xl/tight font-bold tracking-tight">Sign in</h1>
      <p className="mt-1.5 text-muted-foreground">We’ll email you a link that signs you in.</p>
      {note !== undefined && (
        <p className="mt-6 flex gap-2 rounded-tile bg-muted px-3 py-2.5 text-sm">
          <span data-testid="note-dot" className="mt-1.5 size-2 flex-none rounded-full bg-draft-dot" aria-hidden />
          {note}
        </p>
      )}
      <form action={dispatch} className="mt-6">
        <label htmlFor={`${regionId}-email`} className="text-sm font-semibold">
          Email
        </label>
        <input
          ref={field}
          id={`${regionId}-email`}
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby={regionId}
          aria-invalid={state.problem === undefined ? undefined : true}
          className="mt-2 h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/25 aria-invalid:border-destructive"
        />
        {/* Present from the first render, so a message is read even as focus moves to the field. */}
        <p id={regionId} role="status" className="mt-2 text-sm text-destructive empty:mt-0">
          {problem}
        </p>
        <button
          type="submit"
          disabled={!hydrated}
          className="mt-4 h-11 w-full cursor-pointer rounded-lg bg-accent-fill font-semibold text-accent-fill-foreground hover:bg-accent-fill/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Email me a sign-in link
        </button>
        <noscript>
          <p className="mt-3 text-sm text-muted-foreground">Sign-in needs JavaScript. Turn it on, then reload the page.</p>
        </noscript>
      </form>
    </>
  );
}
