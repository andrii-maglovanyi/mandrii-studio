import type { LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loggedTestDatabase, resetDatabase, separateTestDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, readPost } from '../testing/post-helpers.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { createPostgresPostStore } from './postgres-store.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: testStore() });
}

function putTags(app: ReturnType<typeof setup>, id: string, tags: string[]) {
  return app.inject({ method: 'PUT', url: `/studio/posts/${id}/tags`, payload: { tags } });
}

async function tagSlugs(): Promise<string[]> {
  const rows = await testDatabase().selectFrom('tags').select('slug').orderBy('slug').execute();
  return rows.map((row) => row.slug);
}

// The trigger is dropped before a test too, in case an earlier run died before its cleanup.
async function dropFailingTrigger() {
  await sql`DROP TRIGGER IF EXISTS fail_link ON post_tags`.execute(testDatabase());
  await sql`DROP FUNCTION IF EXISTS fail_link()`.execute(testDatabase());
}

describe('PUT /studio/posts/{id}/tags all or nothing', () => {
  beforeEach(dropFailingTrigger);
  afterEach(dropFailingTrigger);

  it('a failure while linking leaves no new tag and the old tags', async () => {
    const app = setup();
    const draft = await createDraft(app);
    await putTags(app, draft.id, ['keep']);
    // A real failure inside the real transaction: the database refuses to link the tag "new-two".
    await sql`CREATE FUNCTION fail_link() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT slug FROM tags WHERE id = NEW.tag_id) = 'new-two' THEN
          RAISE EXCEPTION 'linking refused';
        END IF;
        RETURN NEW;
      END $$`.execute(testDatabase());
    await sql`CREATE TRIGGER fail_link BEFORE INSERT ON post_tags FOR EACH ROW EXECUTE FUNCTION fail_link()`.execute(
      testDatabase(),
    );

    const res = await putTags(app, draft.id, ['new-one', 'new-two']);

    expect(res.statusCode).toBe(500);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(await tagSlugs()).toEqual(['keep']);
    expect((await readPost(app, draft.id)).tags).toEqual([{ slug: 'keep', name: 'keep' }]);
  });
});

describe('PUT /studio/posts/{id}/tags with other transactions open', () => {
  it('waits for a tag that is being created, then uses it: 200 and one tag', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let put: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        await trx.insertInto('tags').values({ slug: 'rust', name: 'Rust' }).execute();
        put = putTags(app, draft.id, ['Rust']);
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });

      const res = await put;

      expect(res?.statusCode).toBe(200);
      expect(res?.json<{ tags: unknown }>().tags).toEqual([{ slug: 'rust', name: 'Rust' }]);
      expect(await tagSlugs()).toEqual(['rust']);
    } finally {
      await holder.destroy();
    }
  });

  it('waits for a change in progress on the post, then replaces what that change left', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let put: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        // Another writer holds the post, has linked the tag "left-behind" and has not committed.
        await sql`SELECT 1 FROM posts WHERE id = ${draft.id} FOR UPDATE`.execute(trx);
        const tag = await trx
          .insertInto('tags')
          .values({ slug: 'left-behind', name: 'left-behind' })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx.insertInto('post_tags').values({ post_id: draft.id, tag_id: tag.id }).execute();
        put = putTags(app, draft.id, ['mine']);
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });

      const res = await put;

      expect(res?.statusCode).toBe(200);
      expect(res?.json<{ tags: unknown }>().tags).toEqual([{ slug: 'mine', name: 'mine' }]);
    } finally {
      await holder.destroy();
    }
  });
});

describe('PUT /studio/posts/{id}/tags lock order', () => {
  it('inserts the new tags in slug order, whatever order the client sent', async () => {
    const logged = loggedTestDatabase();
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(logged.db) });
      const draft = await createDraft(app);
      logged.queries.length = 0;

      const res = await putTags(app, draft.id, ['Zebra', 'Mango', 'Apple']);

      expect(res.statusCode).toBe(200);
      const insert = logged.queries.find((query) => query.sql.startsWith('insert into "tags"'));
      // The parameters are the name and the slug of each row.
      expect(insert?.parameters).toEqual(['Apple', 'apple', 'Mango', 'mango', 'Zebra', 'zebra']);
    } finally {
      await logged.destroy();
    }
  });

  it('two requests naming the same new tags in opposite order never deadlock (stress)', async () => {
    const app = setup();
    for (let round = 0; round < 20; round++) {
      const first = await createDraft(app, `first-${String(round)}`);
      const second = await createDraft(app, `second-${String(round)}`);
      const names = [`x${String(round)}`, `y${String(round)}`];

      const [a, b] = await Promise.all([putTags(app, first.id, names), putTags(app, second.id, names.toReversed())]);

      expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    }
  });
});
