// The author's calendar day, whatever time zone the server runs in.
const londonDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' });

/** `2026-12-27T10:00:00.000Z` → `27 December 2026`. */
export function formatDate(iso: string): string {
  return londonDate.format(new Date(iso));
}
