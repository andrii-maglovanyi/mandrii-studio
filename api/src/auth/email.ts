import { type CallFailure, readJson } from '../contact/outbound.js';
import type { SignInSettings } from './options.js';

export type SignInEmailResult = { sent: true } | { sent: false; outcome: CallFailure };

/** Whether an address is the owner's: compared in lower case, as the address is typed in many ways. */
export function isOwnerAddress(settings: SignInSettings, address: string): boolean {
  return address.toLowerCase() === settings.ownerEmail.toLowerCase();
}

/** The email's text (design.md §5): plain text, the link alone on its line. */
export function signInText(link: string): string {
  return [
    'Sign in to Mandrii Studio with this link:',
    '',
    link,
    '',
    "It works once, for 15 minutes. If you didn't ask to sign in, you can ignore this email.",
    '',
  ].join('\n');
}

/**
 * Sends the link through Resend, as the contact notifications do
 * (`contact/outbound.ts`: no redirects, nothing secret logged). Sent only
 * when Resend's answer holds the email's id.
 */
export async function sendSignInEmail(
  settings: SignInSettings,
  options: { url: string; timeoutMs: number },
  link: string,
): Promise<SignInEmailResult> {
  const answer = await readJson(`${options.url}/emails`, {
    timeoutMs: options.timeoutMs,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${settings.email.apiKey}` },
    body: JSON.stringify({
      from: settings.email.from,
      to: [settings.ownerEmail],
      subject: 'Sign in to Mandrii Studio',
      text: signInText(link),
    }),
  });
  if (!answer.ok) return { sent: false, outcome: answer.outcome };
  const id = typeof answer.json === 'object' && answer.json !== null ? (answer.json as Record<string, unknown>).id : undefined;
  return typeof id === 'string' && id !== '' ? { sent: true } : { sent: false, outcome: 'invalid-response' };
}
