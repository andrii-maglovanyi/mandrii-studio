import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

describe('problem+json errors', () => {
  it('unknown route returns 404 problem+json', async () => {
    const app = buildApp();

    const res = await app.inject({ method: 'GET', url: '/nothing-here' });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: expect.any(String) as unknown,
    });
  });

  it('POST /health returns 404 problem+json', async () => {
    const app = buildApp();

    const res = await app.inject({ method: 'POST', url: '/health' });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', status: 404 });
  });

  it('malformed URL escape returns 400 problem+json', async () => {
    const app = buildApp();

    const res = await app.inject({ method: 'GET', url: '/posts/%E0%A4%A' });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Bad Request', status: 400 });
  });

  it('unexpected error returns 500 without the error message', async () => {
    const app = buildApp();
    app.get('/boom', () => {
      throw new Error('secret database password in message');
    });

    const res = await app.inject({ method: 'GET', url: '/boom' });

    expect(res.statusCode).toBe(500);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toEqual({
      type: 'about:blank',
      title: 'Internal Server Error',
      status: 500,
      detail: expect.any(String) as unknown,
    });
    expect(res.body).not.toContain('secret');
    expect(res.body).not.toContain('at ');
  });
});
