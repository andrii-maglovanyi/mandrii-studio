import type { LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, separateTestDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, readPost } from '../testing/post-helpers.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

describe('two posts swapping slugs at the same time', () => {
  it('the request that Postgres stops as a deadlock is retried and gets 409, not 500', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const a = await createDraft(app, 'a');
    const b = await createDraft(app, 'b');
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    let holderError: unknown;
    let patch: Promise<LightMyRequestResponse> | undefined;
    try {
      await holder.transaction().execute(async (trx) => {
        // The holder plays the other request, which is changing post b's slug. A long
        // deadlock_timeout here makes Postgres stop the API's transaction, not this one.
        // Setting it needs a superuser, which the Compose database's `mandrii` role is.
        await sql`SET LOCAL deadlock_timeout = '10s'`.execute(trx);
        // Its change of b is in progress, so whether "b" is free isn't decided yet.
        await sql`UPDATE posts SET slug = 'b-moving' WHERE id = ${b.id}`.execute(trx);
        // The request holds post a, changes it to "b", and waits to learn whether "b" is free.
        patch = app.inject({ method: 'PATCH', url: `/studio/posts/${a.id}`, payload: { slug: 'b' } });
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
        try {
          // The other request now wants "a", which waits for the request's change of a:
          // each waits for the other, a deadlock. Postgres stops the API's attempt, so
          // post a keeps "a" and this update fails on the unique slug.
          await sql`UPDATE posts SET slug = 'a' WHERE id = ${b.id}`.execute(trx);
        } catch (error) {
          holderError = error;
        }
      });
    } catch (error) {
      // Committing after the expected unique-slug failure rolls the holder back, which is the
      // point. Anything else (such as waitUntilBlocked timing out) is a real failure.
      if (!holderError) throw error;
    } finally {
      await holder.destroy();
    }

    const res = await patch!;

    expect((holderError as { code?: string }).code).toBe('23505');
    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect((await readPost(app, a.id)).slug).toBe('a');
    expect((await readPost(app, b.id)).slug).toBe('b');
  });
});
