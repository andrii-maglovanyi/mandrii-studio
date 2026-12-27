import { beforeEach, describe, expect, it } from 'vitest';
import { contactApp, storedMessages, useFakeServices, validContact } from '../testing/contact-app.js';
import { resetDatabase } from '../testing/database.js';

beforeEach(resetDatabase);
const fake = useFakeServices();

type App = ReturnType<typeof contactApp>;
const send = (app: App, remoteAddress = '203.0.113.7') =>
  app.inject({ method: 'POST', url: '/contact', payload: validContact, remoteAddress });

async function sendFive(app: App, remoteAddress?: string) {
  for (let i = 0; i < 5; i += 1) expect((await send(app, remoteAddress)).statusCode).toBe(202);
}

// specs/contact-form "Rate limit per client".
describe('POST /contact rate limit', () => {
  it('answers the sixth request in the window with 429 problem+json and Retry-After, without verifying or storing it', async () => {
    const app = contactApp(fake());
    await sendFive(app);

    const res = await send(app);

    expect(res.statusCode).toBe(429);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ status: 429, title: 'Too Many Requests', detail: expect.stringMatching(/try again later/i) as unknown });
    // 15 minutes, in seconds, give or take the time the test took.
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(890);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(900);
    expect(fake().siteverify.requests).toHaveLength(5);
    expect(await storedMessages()).toHaveLength(5);
  });

  it('leaves another address unaffected', async () => {
    const app = contactApp(fake());
    await sendFive(app, '203.0.113.7');

    expect((await send(app, '198.51.100.9')).statusCode).toBe(202);
  });

  it('does not limit GET /posts', async () => {
    const app = contactApp(fake());
    await sendFive(app);

    // More than the contact limit, so a limit on every route would show.
    for (let i = 0; i < 6; i += 1) {
      const res = await app.inject({ method: 'GET', url: '/studio/posts', remoteAddress: '203.0.113.7' });
      expect(res.statusCode).toBe(200);
    }
  });

  it('lets the address send again once its window has ended', async () => {
    // One request per second, so the window can't end while the requests are still being sent.
    const app = contactApp(fake(), { rateLimit: { max: 1, timeWindowMs: 1_000 } });
    expect((await send(app)).statusCode).toBe(202);
    expect((await send(app)).statusCode).toBe(429);

    await new Promise((resolve) => setTimeout(resolve, 1_100));

    expect((await send(app)).statusCode).toBe(202);
  });
});
