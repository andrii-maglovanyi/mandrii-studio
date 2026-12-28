import Link from 'next/link';

// The layout's <main> wraps this page. Post pages (/posts/{id}) land here until the
// editor change builds them.
export default function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p>There is nothing at this address yet.</p>
      <p>
        <Link href="/">Back to posts</Link>
      </p>
    </>
  );
}
