'use client';

import Link from 'next/link';
import { PageMain, PageTitle } from './page-title.tsx';

// Next requires an error boundary to be a Client Component. It shows nothing from the
// error: the server logs it, and a page must never show an API's message or a stack.
export default function ErrorPage() {
  return (
    <PageMain>
      <PageTitle>The posts couldn&apos;t be loaded</PageTitle>
      <p className="my-4">The API didn&apos;t answer as expected. Check that it is running, then reload the page.</p>
      <p className="my-4">
        <Link href="/">Back to posts</Link>
      </p>
    </PageMain>
  );
}
