import type { Metadata } from 'next';
import { LinkForm } from './link-form.tsx';

export const metadata: Metadata = { title: 'Finish signing in' };

// The link from the sign-in email (add-owner-login design.md §9). Its token is in the fragment,
// which the server never sees: the page asks before spending it, because mail scanners open
// links to check them.
export default function LinkPage() {
  return (
    <main className="mx-auto w-full max-w-100 px-6 pt-18 pb-10 lg:pt-32">
      <LinkForm />
    </main>
  );
}
