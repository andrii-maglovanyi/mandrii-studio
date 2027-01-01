/**
 * Whether a Server Action's rejection is Next's redirect, which Next follows itself. Next has no
 * public check for it on the client; its digest starts with NEXT_REDIRECT
 * (next/dist/client/components/redirect-error.js).
 */
export function isRedirect(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT;');
}
