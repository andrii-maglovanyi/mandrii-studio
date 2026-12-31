import type { LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, separateTestDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, readPost } from '../testing/post-helpers.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

/**
 * The request starts its transaction and waits for the post. Meanwhile another
 * writer, already holding the post, writes `updated_at` (and `published_at`)
 * with the time of that later moment, then commits. The request's own write
 * comes after, so its times must not be earlier than the other writer's.
 * `now()` is the start of the request's transaction, which is earlier: that
 * is the regression these tests catch.
 */
async function writeAfterAWaitingRequest(
  id: string,
  setup: 'draft' | 'published',
  send: () => Promise<LightMyRequestResponse>,
): Promise<{ res: LightMyRequestResponse; otherWriteAt: number }> {
  const holder = separateTestDatabase({ applicationName: 'test-holder' });
  try {
    let pending: Promise<LightMyRequestResponse> | undefined;
    let otherWriteAt = 0;
    await holder.transaction().execute(async (trx) => {
      await sql`SELECT 1 FROM posts WHERE id = ${id} FOR UPDATE`.execute(trx);
      pending = send();
      await waitUntilBlocked(testDatabase(), await backendPid(trx));
      // Times compare in milliseconds here and in microseconds in Postgres. A pause makes the
      // other write clearly later than the request's transaction start, so the old bug can't
      // pass by landing in the same millisecond.
      await sql`SELECT pg_sleep(0.02)`.execute(trx);
      const { rows } = await sql<{ at: Date }>`
        UPDATE posts SET updated_at = clock_timestamp(),
          status = ${setup}, published_at = CASE WHEN ${setup} = 'published' THEN clock_timestamp() ELSE published_at END
        WHERE id = ${id} RETURNING updated_at AS at`.execute(trx);
      otherWriteAt = rows[0]!.at.getTime();
    });
    const res = await pending!;
    return { res, otherWriteAt };
  } finally {
    await holder.destroy();
  }
}

describe('times never move backwards when a write waits for the post', () => {
  it('PATCH', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const draft = await createDraft(app);

    const { res, otherWriteAt } = await writeAfterAWaitingRequest(draft.id, 'draft', () =>
      app.inject({ method: 'PATCH', url: `/studio/posts/${draft.id}`, payload: { title: 'Changed' } }),
    );

    expect(res.statusCode).toBe(200);
    expect(Date.parse(res.json<{ updatedAt: string }>().updatedAt)).toBeGreaterThanOrEqual(otherWriteAt);
  });

  it('PUT publication: publishedAt and updatedAt', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const draft = await createDraft(app);

    const { res, otherWriteAt } = await writeAfterAWaitingRequest(draft.id, 'draft', () =>
      app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` }),
    );

    const post = res.json<{ updatedAt: string; publishedAt: string }>();
    expect(Date.parse(post.publishedAt)).toBeGreaterThanOrEqual(otherWriteAt);
    expect(Date.parse(post.updatedAt)).toBeGreaterThanOrEqual(otherWriteAt);
  });

  it('DELETE publication: updatedAt is not earlier than publishedAt', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const draft = await createDraft(app);

    const { res, otherWriteAt } = await writeAfterAWaitingRequest(draft.id, 'published', () =>
      app.inject({ method: 'DELETE', url: `/studio/posts/${draft.id}/publication` }),
    );

    expect(res.statusCode).toBe(204);
    const post = await readPost(app, draft.id);
    expect(post.status).toBe('draft');
    expect(Date.parse(post.updatedAt)).toBeGreaterThanOrEqual(otherWriteAt);
    expect(Date.parse(post.updatedAt)).toBeGreaterThanOrEqual(Date.parse(post.publishedAt ?? ''));
  });

  it('PUT tags', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const draft = await createDraft(app);

    const { res, otherWriteAt } = await writeAfterAWaitingRequest(draft.id, 'draft', () =>
      app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/tags`, payload: { tags: ['Go'] } }),
    );

    expect(res.statusCode).toBe(200);
    expect(Date.parse(res.json<{ updatedAt: string }>().updatedAt)).toBeGreaterThanOrEqual(otherWriteAt);
  });
});
