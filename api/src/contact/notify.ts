import type { FastifyBaseLogger } from 'fastify';
import type { ContactConfig } from '../config.js';
import { type CallFailure, readJson } from './outbound.js';
import type { ContactStore, NotificationKind } from './store.js';

export interface StoredMessage {
  id: string;
  name: string;
  email: string;
  message: string;
}

export interface NotifyOptions {
  config: ContactConfig;
  store: ContactStore;
  urls: { resend: string; telegram: string };
  /** Per call; 5 s by default. */
  timeoutMs?: number;
  log: FastifyBaseLogger;
}

export const realResendUrl = 'https://api.resend.com';
export const realTelegramUrl = 'https://api.telegram.org';

type SendResult = { sent: true } | { sent: false; outcome: CallFailure };

const field = (json: unknown, name: string): unknown =>
  typeof json === 'object' && json !== null ? (json as Record<string, unknown>)[name] : undefined;

/**
 * Sent only when the service confirms it (design.md §4 step 2): Resend's
 * answer holds the email's id, Telegram's holds `ok: true`. Any other 2xx
 * answer is a failure, never a send.
 */
function confirmed(answer: Awaited<ReturnType<typeof readJson>>, isConfirmation: (json: unknown) => boolean): SendResult {
  if (!answer.ok) return { sent: false, outcome: answer.outcome };
  return isConfirmation(answer.json) ? { sent: true } : { sent: false, outcome: 'invalid-response' };
}

const resendConfirms = (json: unknown) => {
  const id = field(json, 'id');
  return typeof id === 'string' && id !== '';
};
const telegramConfirms = (json: unknown) => field(json, 'ok') === true;

async function sendEmail(
  email: NonNullable<ContactConfig['email']>,
  url: string,
  timeoutMs: number,
  message: StoredMessage,
): Promise<SendResult> {
  const answer = await readJson(`${url}/emails`, {
    timeoutMs,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${email.apiKey}` },
    body: JSON.stringify({ from: email.from, to: [email.to], subject: 'Contact form', text: message.message }),
  });
  return confirmed(answer, resendConfirms);
}

async function sendTelegram(
  telegram: NonNullable<ContactConfig['telegram']>,
  url: string,
  timeoutMs: number,
  message: StoredMessage,
): Promise<SendResult> {
  const answer = await readJson(`${url}/bot${telegram.botToken}/sendMessage`, {
    timeoutMs,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: telegram.chatId, text: message.message }),
  });
  return confirmed(answer, telegramConfirms);
}

/** A Postgres error code such as 57P01, never the message (it can hold row values). */
function codeOf(error: unknown): string | undefined {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code.slice(0, 16) : undefined;
}

/**
 * Tells the owner about a stored message by email and by Telegram, in
 * parallel and independently (design.md §4). Records each time the service
 * confirmed. Never rejects: every failure is logged as the service and an
 * outcome only, so nothing secret or personal reaches the log.
 */
export async function notify(options: NotifyOptions, message: StoredMessage): Promise<void> {
  const { config, store, urls, log } = options;
  const timeoutMs = options.timeoutMs ?? 5_000;

  const run = async (service: NotificationKind, send: () => Promise<SendResult>) => {
    try {
      const result = await send();
      if (!result.sent) {
        log.warn({ service, outcome: result.outcome }, 'notification not sent');
        return;
      }
      await store.markSent(message.id, service);
    } catch (error) {
      log.warn({ service, outcome: 'record-failed', code: codeOf(error) }, 'notification not recorded');
    }
  };

  const { email, telegram } = config;
  await Promise.allSettled([
    email ? run('email', () => sendEmail(email, urls.resend, timeoutMs, message)) : undefined,
    telegram ? run('telegram', () => sendTelegram(telegram, urls.telegram, timeoutMs, message)) : undefined,
  ]);
}

/** Promises still running, so shutdown can wait for them. */
export function createPendingSet() {
  const pending = new Set<Promise<void>>();
  return {
    add: (task: Promise<void>): void => {
      // notify never rejects; the catch only keeps a bug from going unhandled.
      const tracked = task.catch(() => {}).finally(() => pending.delete(tracked));
      pending.add(tracked);
    },
    /** Resolves once every task added so far, and any added meanwhile, has settled. */
    drain: async (): Promise<void> => {
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },
  };
}
