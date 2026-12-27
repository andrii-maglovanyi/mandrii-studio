import { beforeEach, describe, expect, it } from 'vitest';
import { contactApp, fullContactConfig, storedMessages, useFakeServices, validContact } from '../testing/contact-app.js';
import { resetDatabase } from '../testing/database.js';
import { emailSubject } from './notify.js';

beforeEach(resetDatabase);
const fake = useFakeServices();

async function sendAndDrain(payload: object = validContact) {
  const app = contactApp(fake(), { config: fullContactConfig });
  const res = await app.inject({ method: 'POST', url: '/contact', payload });
  expect(res.statusCode).toBe(202);
  await app.drainNotifications();
  const [row] = await storedMessages();
  return { id: row?.id ?? '' };
}

interface EmailBody {
  from: string;
  to: string[];
  reply_to: string[];
  subject: string;
  text: string;
  html?: string;
}

interface TelegramBody {
  chat_id: string;
  text: string;
  parse_mode?: string;
  link_preview_options?: { is_disabled?: boolean };
}

const lastEmail = () => fake().email.requests.at(-1);
const lastTelegram = () => fake().telegram.requests.at(-1)?.body as TelegramBody;

// A lone half of a surrogate pair: a character split in two.
const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

// specs/contact-notifications "Email content".
describe('the email', () => {
  it('goes from and to the configured addresses with the visitor as the only reply-to', async () => {
    await sendAndDrain();

    const body = lastEmail()?.body as EmailBody;
    expect(body.from).toBe('Mandrii Studio <contact@mandrii.com>');
    expect(body.to).toEqual(['owner@example.com']);
    expect(body.reply_to).toEqual(['Ann@Example.com']);
    expect(lastEmail()?.headers.authorization).toBe('Bearer resend-api-key-value');
  });

  it('is plain text holding the name, email and message unchanged, keyed by the message id', async () => {
    const message = 'Hello **there**\n<b>not html</b> & [a](https://example.com)';
    const { id } = await sendAndDrain({ ...validContact, message });

    const body = lastEmail()?.body as EmailBody;
    expect(body.html).toBeUndefined();
    expect(body.text).toContain(message);
    expect(body.text).toContain('Ann');
    expect(body.text).toContain('Ann@Example.com');
    expect(id).not.toBe('');
    expect(lastEmail()?.headers['idempotency-key']).toBe(`contact-message/${id}/email`);
  });

  it('has a subject naming the visitor', async () => {
    await sendAndDrain();

    expect((lastEmail()?.body as EmailBody).subject).toBe('Contact form: Ann');
  });

  it('has no line break in the subject when the name holds one', async () => {
    await sendAndDrain({ ...validContact, name: 'Ann\r\nBcc: x@example.com\u2028\u0007end' });

    const { subject } = lastEmail()?.body as EmailBody;
    expect(subject).toBe('Contact form: Ann Bcc: x@example.com end');
  });
});

describe('emailSubject', () => {
  // U+202E (right-to-left override) would make "Ann gpj.exe" display reversed; U+200B is invisible.
  it('drops bidi and other format characters', () => {
    expect(emailSubject('Ann\u202Egpj.exe\u202C\u200B\u2066x\u2069')).toBe('Contact form: Anngpj.exex');
  });

  it('is at most 150 characters, cut on a whole character', () => {
    const subject = emailSubject('😀'.repeat(200));

    expect(Array.from(subject)).toHaveLength(150);
    expect(subject.startsWith('Contact form: 😀')).toBe(true);
    expect(subject).not.toMatch(loneSurrogate);
  });
});

// specs/contact-notifications "Telegram content".
describe('the Telegram message', () => {
  it('goes to the chat as plain text with link previews off, holding the message unchanged', async () => {
    await sendAndDrain();

    const body = lastTelegram();
    expect(fake().telegram.requests.at(-1)?.path).toBe('/bot123456:telegram-bot-token-value/sendMessage');
    expect(body.chat_id).toBe('987654');
    expect(body).not.toHaveProperty('parse_mode');
    expect(body.link_preview_options).toEqual({ is_disabled: true });
    expect(body.text).toContain('Hello **there**');
    expect(body.text).toContain('Ann');
    expect(body.text).toContain('Ann@Example.com');
  });

  it('cuts a 5000-character message to at most 4096 characters ending with the note', async () => {
    await sendAndDrain({ ...validContact, message: 'm'.repeat(5000) });

    const { text } = lastTelegram();
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(text.length).toBeGreaterThan(4000);
    expect(text.endsWith('… (full text in the email)')).toBe(true);
  });

  // One of the two offsets puts the cut inside an emoji, whatever the header length.
  it.each([1, 2])('never splits an emoji at the cut (offset %i)', async (offset) => {
    await sendAndDrain({ ...validContact, message: 'a'.repeat(offset) + '😀'.repeat(2400) });

    const { text } = lastTelegram();
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(text).not.toMatch(loneSurrogate);
    expect(text.endsWith('… (full text in the email)')).toBe(true);
  });

  it('keeps a message that fits whole, with no note', async () => {
    await sendAndDrain({ ...validContact, message: 'm'.repeat(3900) });

    const { text } = lastTelegram();
    expect(text).toContain('m'.repeat(3900));
    expect(text).not.toContain('full text in the email');
  });
});
