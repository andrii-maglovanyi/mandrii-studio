'use client';

import Link from 'next/link';

// Next requires an error boundary to be a Client Component. It shows nothing from the
// error: the server logs it, and a page must never show an API's message or a stack.
export default function ErrorPage() {
  return (
    <main>
      <h1>This page couldn&apos;t be loaded</h1>
      <p>Something went wrong on our side. Please try again in a moment.</p>
      <p>
        <Link href="/">Go to the home page</Link>
      </p>
    </main>
  );
}
