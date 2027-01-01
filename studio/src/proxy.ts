import { NextResponse, type NextRequest } from 'next/server';

/** Host names the studio answers to on this machine. */
const loopbackNames = ['127.0.0.1', 'localhost'];

/** A plain host name: dot-separated labels of letters, digits and inner hyphens, nothing else. */
const hostNamePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

/** Whether a `STUDIO_HOST` value is a plain host name (the Wi-Fi server checks it by the same rule). */
export function isPlainHostName(value: string): boolean {
  return value.length <= 253 && hostNamePattern.test(value);
}

/** The pages and files that need no session (add-owner-login design.md §8). */
function isOpen(pathname: string): boolean {
  return pathname === '/sign-in' || pathname === '/sign-in/link' || pathname.startsWith('/_next/') || pathname === '/favicon.ico';
}

function misdirected(): NextResponse {
  return new NextResponse('This address is not served here.\n', {
    status: 421,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

/**
 * The studio's proxy for these settings. It throws when `STUDIO_HOST` isn't a plain host
 * name, so a mistake stops the server when the module loads rather than on a request.
 */
export function createProxy(env: Readonly<Record<string, string | undefined>>) {
  const configured = env.STUDIO_HOST?.toLowerCase();
  if (configured !== undefined && !isPlainHostName(configured)) {
    throw new Error(`STUDIO_HOST must be a plain host name such as MacBook-Pro.local, not ${JSON.stringify(env.STUDIO_HOST)}.`);
  }
  const names = new Set(configured === undefined ? loopbackNames : [...loopbackNames, configured]);

  /**
   * Answers 421 unless the `Host` header, lower-cased with its port removed, names this
   * machine exactly. The studio listens on 127.0.0.1, but a web page open in the owner's
   * browser can point its own domain there (DNS rebinding) and read the studio as its own
   * origin; its requests then carry that domain in `Host`. Then, with `STUDIO_HOST` set, a
   * page navigation to a loopback name goes to the Wi-Fi address, so the cookie lives at one
   * origin; Next's own fetches (no `Sec-Fetch-Mode: navigate`) stay. Last, a `GET` or `HEAD`
   * without the session cookie goes to `/sign-in`; other methods pass, so a Server Action can
   * answer as signed out itself. Runs on every request (no matcher).
   */
  return function proxy(request: NextRequest): NextResponse {
    const host = (request.headers.get('host') ?? '').toLowerCase();
    const name = host.replace(/:\d+$/, '');
    if (!names.has(name)) return misdirected();

    if (configured !== undefined && name !== configured && request.headers.get('sec-fetch-mode') === 'navigate') {
      const port = /:\d+$/.exec(host)?.[0] ?? '';
      const { pathname, search } = request.nextUrl;
      return NextResponse.redirect(`https://${configured}${port}${pathname}${search}`, 307);
    }

    const reads = request.method === 'GET' || request.method === 'HEAD';
    if (reads && !isOpen(request.nextUrl.pathname) && !request.cookies.has('__Host-session')) {
      // On the Host the browser used (checked above): request.nextUrl says localhost for
      // 127.0.0.1, another origin, without the cookie that sign-in then sets.
      return NextResponse.redirect(`${request.nextUrl.protocol}//${host}/sign-in`, 307);
    }
    return NextResponse.next();
  };
}

export const proxy = createProxy(process.env);
