import { afterEach, describe, expect, it } from 'vitest';
import { type FakeServices, startFakeServices } from './fake-services.js';
import { waitFor } from './wait-for.js';

let fake: FakeServices | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

async function post(url: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, text: await res.text() };
}

describe('fake services', () => {
  it('answers siteverify with success by default, then with what the test set, recording each request', async () => {
    fake = await startFakeServices();
    const url = `${fake.urls.turnstile}/turnstile/v0/siteverify`;

    const first = await post(url, { secret: 's', response: 't1' });
    fake.siteverify.respond({ status: 200, json: { success: false, 'error-codes': ['invalid-input-response'] } });
    const second = await post(url, { secret: 's', response: 't2' });

    expect(first).toEqual({ status: 200, text: JSON.stringify({ success: true, 'error-codes': [] }) });
    expect(JSON.parse(second.text)).toEqual({ success: false, 'error-codes': ['invalid-input-response'] });
    expect(fake.siteverify.requests.map((request) => request.body)).toEqual([
      { secret: 's', response: 't1' },
      { secret: 's', response: 't2' },
    ]);
  });

  it('answers /emails with an id by default and records headers', async () => {
    fake = await startFakeServices();

    const res = await post(`${fake.urls.resend}/emails`, { to: ['a@b.co'] }, { authorization: 'Bearer k' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.text)).toEqual({ id: expect.any(String) as unknown });
    expect(fake.email.requests).toMatchObject([{ path: '/emails', body: { to: ['a@b.co'] }, headers: { authorization: 'Bearer k' } }]);
  });

  it('answers sendMessage under any bot token, recording the path', async () => {
    fake = await startFakeServices();
    fake.telegram.respond({ status: 500, text: 'not json' });

    const res = await post(`${fake.urls.telegram}/bot123:abc/sendMessage`, { chat_id: '1', text: 'hi' });

    expect(res).toEqual({ status: 500, text: 'not json' });
    expect(fake.telegram.requests).toMatchObject([{ path: '/bot123:abc/sendMessage', body: { chat_id: '1', text: 'hi' } }]);
  });

  it('answers Telegram with ok: true by default', async () => {
    fake = await startFakeServices();

    const res = await post(`${fake.urls.telegram}/botX/sendMessage`, {});

    expect(JSON.parse(res.text)).toMatchObject({ ok: true });
  });

  it('answers after the delay the test set', async () => {
    fake = await startFakeServices();
    fake.email.respond({ status: 200, json: { id: 'late' }, delayMs: 150 });

    const started = Date.now();
    const res = await post(`${fake.urls.resend}/emails`, {});

    expect(Date.now() - started).toBeGreaterThanOrEqual(140);
    expect(JSON.parse(res.text)).toEqual({ id: 'late' });
  });

  it('closes promptly while a request is hanging', async () => {
    fake = await startFakeServices();
    fake.email.respond('hang');
    const hanging = fetch(`${fake.urls.resend}/emails`, { method: 'POST', body: '{}' }).catch((error: unknown) => error);
    await waitFor(() => fake?.email.requests.length === 1, 'the hanging request to arrive');

    const started = Date.now();
    await fake.close();
    fake = undefined;

    expect(Date.now() - started).toBeLessThan(500);
    expect(await hanging).toBeInstanceOf(Error);
  });

  it('cancels a delayed answer on close, leaving no timer behind', async () => {
    fake = await startFakeServices();
    fake.email.respond({ status: 200, json: { id: 'late' }, delayMs: 60_000 });
    const timers = () => process.getActiveResourcesInfo().filter((kind) => kind === 'Timeout').length;
    const before = timers();
    const pending = fetch(`${fake.urls.resend}/emails`, { method: 'POST', body: '{}' }).catch((error: unknown) => error);
    await waitFor(() => fake?.email.requests.length === 1 && timers() > before, 'the delayed answer to be scheduled');

    await fake.close();
    fake = undefined;
    await pending;

    expect(timers()).toBe(before);
  });
});
