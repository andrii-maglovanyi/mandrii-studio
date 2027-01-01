import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { SignInForm } from './sign-in-form.tsx';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * Over plain HTTP, Safari refuses the Secure session cookie, even on 127.0.0.1
 * (add-owner-login tasks 1.1), so it would look signed in and then show this page again.
 * Next sets X-Forwarded-Proto from the socket unless a proxy sent one.
 */
async function servedOverHttp(): Promise<boolean> {
  return (await headers()).get('x-forwarded-proto') !== 'https';
}

/** The Wi-Fi server's address (design.md §12): its host name, and the port `npm run wifi` uses. */
function wifiAddress(): string {
  return `https://${process.env.STUDIO_HOST ?? 'MacBook-Pro.local'}:3002`;
}

// The sign-in page (add-owner-login design.md §9): no rail and no Account menu, the root
// layout's theme from the first byte.
export default async function SignInPage() {
  const http = await servedOverHttp();
  return (
    <main className="mx-auto w-full max-w-100 px-6 pt-18 pb-10 lg:pt-32">
      <SignInForm />
      {http && (
        <p className="mt-8 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
          Safari can’t keep a sign-in on plain HTTP. Run <code className="font-mono text-foreground">npm run wifi -w studio</code> and open{' '}
          <span className="font-medium text-foreground [overflow-wrap:anywhere]">{wifiAddress()}</span> instead.
        </p>
      )}
    </main>
  );
}
