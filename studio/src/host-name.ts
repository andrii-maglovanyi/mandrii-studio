/** A plain host name: dot-separated labels of letters, digits and inner hyphens, nothing else. */
const hostNamePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

/**
 * Whether a `STUDIO_HOST` value is a plain host name. The proxy and the Wi-Fi server check it
 * by this rule; it lives apart from `proxy.ts`, whose module throws on a bad `STUDIO_HOST`
 * when it loads, so the Wi-Fi server can import it and print its own message instead.
 */
export function isPlainHostName(value: string): boolean {
  return value.length <= 253 && hostNamePattern.test(value);
}
