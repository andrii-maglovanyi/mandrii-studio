import Link from 'next/link';
import { PageMain, PageTitle } from './page-title.tsx';

// The layout's <main> wraps this page. Post pages (/posts/{id}) land here until the
// editor change builds them.
export default function NotFound() {
  return (
    <PageMain>
      <PageTitle>Page not found</PageTitle>
      <p className="my-4">There is nothing at this address yet.</p>
      <p className="my-4">
        <Link href="/">Back to posts</Link>
      </p>
    </PageMain>
  );
}
