import Link from 'next/link';
import { PageMain, PageTitle } from './page-title.tsx';

// An address the studio doesn't have, and a post the API doesn't have (/posts/{id}).
export default function NotFound() {
  return (
    <PageMain>
      <PageTitle>Page not found</PageTitle>
      <p className="my-4">There is nothing at this address.</p>
      <p className="my-4">
        <Link href="/">Back to posts</Link>
      </p>
    </PageMain>
  );
}
