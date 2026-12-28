'use client';

import Link from 'next/link';

// Next requires an error boundary to be a Client Component. It shows nothing from the
// error: the server logs it, and a page must never show an API's message or a stack.
export default function ErrorPage() {
  return (
    <>
      <h1>The posts couldn&apos;t be loaded</h1>
      <p>The API didn&apos;t answer as expected. Check that it is running, then reload the page.</p>
      <p>
        <Link href="/">Back to posts</Link>
      </p>
    </>
  );
}
