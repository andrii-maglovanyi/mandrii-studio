import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { createProxy } from './proxy.ts';

// add-owner-login design.md §8: specs/studio-site "Only local host names are served", "The Wi-Fi
// address is the one address", "Not-found and error pages", specs/studio-sign-in "Studio pages
// need a session".

const session = '__Host-session=token';

function request(path: string, { host = '127.0.0.1:3002', method = 'GET', cookie = session, mode }: { host?: string; method?: string; cookie?: string | null; mode?: string } = {}) {
  const headers: Record<string, string> = { host };
  if (cookie !== null) headers.cookie = cookie;
  if (mode !== undefined) headers['sec-fetch-mode'] = mode;
  return new NextRequest(`http://${host}${path}`, { method, headers });
}

/** What the proxy did: passed the request on, or answered with this status (and Location). */
function outcome(response: Response) {
  if (response.headers.get('x-middleware-next') === '1') return 'next';
  const location = response.headers.get('location');
  return location === null ? String(response.status) : `${String(response.status)} ${location}`;
}

const wifi = createProxy({ STUDIO_HOST: 'MacBook-Pro.local' });
const local = createProxy({});

describe('the host check', () => {
  it.each(['127.0.0.1:3002', 'localhost:3002', 'LOCALHOST:3002', 'macbook-pro.local:3002', 'MacBook-Pro.local:3002'])('passes %j with STUDIO_HOST set', (host) => {
    expect(outcome(wifi(request('/sign-in', { host })))).toBe('next');
  });

  it.each(['evil.example', 'localhost.evil.example', '127.0.0.1.evil.example', 'macbook-pro.local.evil.example', 'evil.example:3002'])('answers %j with 421 in plain text', async (host) => {
    const response = wifi(request('/', { host }));
    expect(response.status).toBe(421);
    expect(response.headers.get('content-type')).toMatch(/^text\/plain/);
    expect(await response.text()).not.toContain('<');
  });

  it('without STUDIO_HOST answers its name with 421', () => {
    expect(outcome(local(request('/', { host: 'macbook-pro.local:3002' })))).toBe('421');
  });

  it.each(['', 'macbook pro.local', 'evil.example/x', 'user@host', 'host:3002', '-host.local', 'host..local'])('refuses STUDIO_HOST %j', (value) => {
    expect(() => createProxy({ STUDIO_HOST: value })).toThrow(/STUDIO_HOST/);
  });
});

describe('the Wi-Fi address', () => {
  it('redirects a navigation to localhost there, with its path and query', () => {
    expect(outcome(wifi(request('/posts/x?q=a', { host: 'localhost:3002', mode: 'navigate' })))).toBe('307 https://macbook-pro.local:3002/posts/x?q=a');
  });

  it('redirects a navigation to 127.0.0.1 too', () => {
    expect(outcome(wifi(request('/', { host: '127.0.0.1:3002', mode: 'navigate' })))).toBe('307 https://macbook-pro.local:3002/');
  });

  it.each([undefined, 'cors', 'no-cors', 'same-origin'])('leaves a request with Sec-Fetch-Mode %j alone', (mode) => {
    expect(outcome(wifi(request('/posts/x', { host: 'localhost:3002', ...(mode !== undefined && { mode }) })))).toBe('next');
  });

  it('leaves a navigation already at the Wi-Fi address alone', () => {
    expect(outcome(wifi(request('/', { host: 'MacBook-Pro.local:3002', mode: 'navigate' })))).toBe('next');
  });

  it('leaves a navigation alone when STUDIO_HOST is localhost itself', () => {
    expect(outcome(createProxy({ STUDIO_HOST: 'localhost' })(request('/', { host: 'localhost:3002', mode: 'navigate' })))).toBe('next');
  });

  it('redirects nothing without STUDIO_HOST', () => {
    expect(outcome(local(request('/', { host: 'localhost:3002', mode: 'navigate' })))).toBe('next');
  });
});

// The redirect keeps the Host the browser used: NextRequest's own URL turns 127.0.0.1 into
// localhost, another origin, whose cookies the browser keeps apart.
describe('the session cookie', () => {
  it.each(['/', '/posts/x', '/drafts'])('sends a GET of %j without it to /sign-in', (path) => {
    expect(outcome(local(request(path, { cookie: null })))).toBe('307 http://127.0.0.1:3002/sign-in');
  });

  it('sends a HEAD without it to /sign-in', () => {
    expect(outcome(local(request('/', { method: 'HEAD', cookie: null })))).toBe('307 http://127.0.0.1:3002/sign-in');
  });

  it('counts only the session cookie', () => {
    expect(outcome(local(request('/', { cookie: 'theme=dark' })))).toBe('307 http://127.0.0.1:3002/sign-in');
  });

  it.each(['POST', 'PUT', 'DELETE'])('passes a %s without it, so a Server Action answers signed-out itself', (method) => {
    expect(outcome(local(request('/posts/x', { method, cookie: null })))).toBe('next');
  });

  it.each(['/sign-in', '/sign-in/link', '/_next/static/x.js', '/favicon.ico'])('passes %j without it', (path) => {
    expect(outcome(local(request(path, { cookie: null })))).toBe('next');
  });

  it.each(['/sign-inx', '/sign-in-later', '/_nextx'])('doesn’t pass %j, which only starts like an open path', (path) => {
    expect(outcome(local(request(path, { cookie: null })))).toBe('307 http://127.0.0.1:3002/sign-in');
  });

  it('passes a page with the cookie', () => {
    expect(outcome(local(request('/')))).toBe('next');
  });
});
