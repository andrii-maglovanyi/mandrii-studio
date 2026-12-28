import { NextResponse, type NextRequest } from 'next/server';

/** Host names the studio answers to while it runs only on this machine. */
const localNames = new Set(['127.0.0.1', 'localhost']);

/**
 * Answers 421 unless the `Host` header names this machine. The studio listens on
 * 127.0.0.1 only, but a web page open in the owner's browser can point its own domain at
 * 127.0.0.1 (DNS rebinding) and read the studio as its own origin; its requests then
 * carry that domain in `Host`. Runs on every request (no matcher). When the studio is
 * deployed, the allowed name becomes its configured host name (design.md §2).
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get('host') ?? '';
  const name = host.replace(/:\d+$/, '');
  if (localNames.has(name)) return NextResponse.next();
  return new NextResponse('This address is not served here.\n', {
    status: 421,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
