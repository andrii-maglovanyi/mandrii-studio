import type { LightMyRequestResponse } from 'fastify';
import { CompiledQuery } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loggedTestDatabase, resetDatabase, testDatabase } from '../testing/database.js';
import { createPostgresPostStore } from './postgres-store.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: createPostgresPostStore(testDatabase()) });
}

let inserted = 0;

/**
 * Inserts a post with this title and body, updated one minute after the
 * previous one inserted by this file, and returns its id.
 */
async function insertPost(title: string | null, body: string): Promise<string> {
  inserted += 1;
  const row = await testDatabase()
    .insertInto('posts')
    .values({ slug: `post-${String(inserted)}`, title, body, updated_at: new Date(Date.UTC(2026, 0, 1, 0, inserted)) })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

/** Publishes the post directly in storage, dated `day` of January 2026. */
async function publish(id: string, day = 1): Promise<void> {
  await testDatabase()
    .updateTable('posts')
    .set({ status: 'published', published_at: new Date(Date.UTC(2026, 0, day)) })
    .where('id', '=', id)
    .execute();
}

/** Gives the post the tag with this slug, creating the tag when needed. */
async function tag(id: string, slug: string): Promise<void> {
  const db = testDatabase();
  await db.insertInto('tags').values({ slug, name: slug }).onConflict((c) => c.doNothing()).execute();
  const row = await db.selectFrom('tags').select('id').where('slug', '=', slug).executeTakeFirstOrThrow();
  await db.insertInto('post_tags').values({ post_id: id, tag_id: row.id }).execute();
}

interface Page {
  items: { id: string }[];
  nextCursor: string | null;
}

async function search(app: ReturnType<typeof setup>, query: string): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'GET', url: `/studio/posts?${query}` });
}

async function idsFor(app: ReturnType<typeof setup>, query: string): Promise<string[]> {
  const res = await search(app, query);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<Page>().items.map((item) => item.id);
}

const qMessage = 'must be 1 to 100 characters with a visible character and no NUL (U+0000) character';

function qError(res: LightMyRequestResponse) {
  expect(res.statusCode, res.body).toBe(400);
  return res.json<{ errors?: { field: string; message: string }[] }>().errors;
}

describe('studio list search', () => {
  it('finds a word in the title or the body', async () => {
    const a = await insertPost('Trip to the sea', 'We went.');
    const b = await insertPost('Holiday', 'The sea was calm.');
    await insertPost('Mountains', 'High and cold.');

    expect(await idsFor(setup(), 'q=sea')).toEqual([b, a]);
  });

  it('finds part of a word', async () => {
    const post = await insertPost('Київ', 'Гуляли містом.');
    await insertPost('Other', 'Nothing here.');

    expect(await idsFor(setup(), `q=${encodeURIComponent('міст')}`)).toEqual([post]);
  });

  it('finds an untitled post by its body', async () => {
    const post = await insertPost(null, 'Went to the sea.');

    expect(await idsFor(setup(), 'q=sea')).toEqual([post]);
  });

  it('answers 200 with an empty page when nothing matches', async () => {
    await insertPost('Trip to the sea', 'We went.');

    const res = await search(setup(), 'q=rust');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [], nextCursor: null });
  });
});

describe('studio search value', () => {
  it('accepts 100 characters', async () => {
    const res = await search(setup(), `q=${encodeURIComponent('ї'.repeat(100))}`);

    expect(res.statusCode, res.body).toBe(200);
  });

  it.each([
    ['empty', 'q='],
    ['blank', 'q=%20%20'],
    ['101 characters', `q=${encodeURIComponent('ї'.repeat(101))}`],
    ['with NUL', 'q=a%00b'],
    ['sent twice', 'q=sea&q=trip'],
  ])('rejects a q that is %s, naming q', async (_case, query) => {
    expect(qError(await search(setup(), query))).toEqual([{ field: 'q', message: qMessage }]);
  });
});

describe('studio search with several words', () => {
  it('needs every word, in the title or the body', async () => {
    const a = await insertPost('sea', 'A long trip.');
    await insertPost('sea', 'Calm water.');

    expect(await idsFor(setup(), 'q=sea%20trip')).toEqual([a]);
  });

  it('splits words at any whitespace', async () => {
    const a = await insertPost('sea', 'A long trip.');
    await insertPost('sea', 'Calm water.');

    expect(await idsFor(setup(), 'q=sea%09%20%20trip')).toEqual([a]);
  });

  it('finds a post that holds a repeated word once', async () => {
    const post = await insertPost('sea', 'Calm water.');

    expect(await idsFor(setup(), 'q=sea%20sea')).toEqual([post]);
  });

  it('finds words in any order', async () => {
    const post = await insertPost(null, 'A trip to the sea.');

    expect(await idsFor(setup(), 'q=sea%20trip')).toEqual([post]);
  });

  it('combines with status and tag', async () => {
    const draft = await insertPost('sea', 'Travel notes.');
    const published = await insertPost('sea', 'Travel notes.');
    const untagged = await insertPost('sea', 'Other notes.');
    await tag(draft, 'travel');
    await tag(published, 'travel');
    await publish(published);
    await publish(untagged);

    expect(await idsFor(setup(), 'q=sea&status=published&tag=travel')).toEqual([published]);
  });

  it('pages through the matching posts only', async () => {
    const one = await insertPost('sea one', '');
    await insertPost('Hills', '');
    const two = await insertPost('sea two', '');
    await insertPost('Lakes', '');
    const three = await insertPost('sea three', '');
    const app = setup();

    const first = (await search(app, 'q=sea&limit=2')).json<Page>();
    const cursor = encodeURIComponent(first.nextCursor ?? '');
    const second = (await search(app, `q=sea&limit=2&cursor=${cursor}`)).json<Page>();

    expect([...first.items, ...second.items].map((item) => item.id)).toEqual([three, two, one]);
    expect(second.nextCursor).toBeNull();
  });

  it('treats % and _ as plain characters', async () => {
    const percent = await insertPost(null, '50% off');
    await insertPost(null, '50 off');
    const underscore = await insertPost(null, 'a_b');
    await insertPost(null, 'axb');
    const app = setup();

    expect(await idsFor(app, 'q=50%25')).toEqual([percent]);
    expect(await idsFor(app, 'q=a_b')).toEqual([underscore]);
  });
});

describe('the studio search query', () => {
  /** The plan Postgres chooses for the store's last statement, as text. */
  async function planOfSearch(q: string): Promise<{ plan: string; parameters: readonly unknown[] }> {
    const logged = loggedTestDatabase();
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(logged.db) });
      const res = await app.inject({ method: 'GET', url: `/studio/posts?q=${encodeURIComponent(q)}` });
      expect(res.statusCode, res.body).toBe(200);
      const last = logged.queries.at(-1);
      if (!last) throw new Error('no query was logged');
      const explained = await logged.db.executeQuery<{ 'QUERY PLAN': string }>(
        CompiledQuery.raw(`EXPLAIN (VERBOSE, COSTS OFF) ${last.sql}`, [...last.parameters]),
      );
      return { plan: explained.rows.map((row) => row['QUERY PLAN']).join('\n'), parameters: last.parameters };
    } finally {
      await logged.destroy();
    }
  }

  it('builds the searched document once per post, however many words', async () => {
    await insertPost('sea', 'A long trip.');

    const { plan } = await planOfSearch('sea trip calm');

    // The document's expression starts `COALESCE(posts.title`; the scan's
    // column list names the bare columns, so they can't be counted.
    expect(plan.match(/COALESCE\(posts\.title/g)).toHaveLength(1);
  });

  it('searches for a repeated word once', async () => {
    const { parameters } = await planOfSearch('sea sea sea');

    expect(parameters.filter((value) => value === 'sea')).toHaveLength(1);
  });
});

describe('studio search ignores case and stress marks only', () => {
  const q = (text: string) => `q=${encodeURIComponent(text)}`;

  it('ignores case', async () => {
    const post = await insertPost('Їжак у Києві', '');
    const app = setup();

    expect(await idsFor(app, q('їжак'))).toEqual([post]);
    expect(await idsFor(app, q('КИЄВІ'))).toEqual([post]);
  });

  it('folds a letter whose other case is longer', async () => {
    const post = await insertPost('Straße', '');
    const app = setup();

    expect(await idsFor(app, q('STRASSE'))).toEqual([post]);
    expect(await idsFor(app, q('straße'))).toEqual([post]);
  });

  it('matches the three apostrophes with each other', async () => {
    const ascii = await insertPost(null, "м'ята");
    const right = await insertPost(null, 'м’ята');
    const modifier = await insertPost(null, 'мʼята');
    await insertPost(null, 'мята');
    const app = setup();

    for (const spelling of ["м'ята", 'м’ята', 'мʼята']) {
      expect(await idsFor(app, q(spelling)), spelling).toEqual([modifier, right, ascii]);
    }
  });

  it('matches a letter stored as a base letter and a combining mark', async () => {
    const post = await insertPost(null, '\u0456\u0308жак');
    const app = setup();

    expect(await idsFor(app, q('ї'))).toEqual([post]);
    expect(await idsFor(app, q('і'))).toEqual([]);
  });

  it('keeps Ukrainian letters distinct', async () => {
    const yizhak = await insertPost(null, 'їжак');
    const ganok = await insertPost(null, 'ґанок');
    const yenot = await insertPost(null, 'єнот');
    const yty = await insertPost(null, 'йти');
    const app = setup();

    for (const other of ['іжак', 'ганок', 'енот', 'ити']) {
      expect(await idsFor(app, q(other)), other).toEqual([]);
    }
    expect(await idsFor(app, q('їжак'))).toEqual([yizhak]);
    expect(await idsFor(app, q('ґанок'))).toEqual([ganok]);
    expect(await idsFor(app, q('єнот'))).toEqual([yenot]);
    expect(await idsFor(app, q('йти'))).toEqual([yty]);
  });

  it('ignores stress marks', async () => {
    const stressed = await insertPost(null, 'за\u0301мок');
    const plain = await insertPost(null, 'замок');
    const app = setup();

    expect(await idsFor(app, q('за'))).toEqual([plain, stressed]);
    expect(await idsFor(app, q('замок'))).toEqual([plain, stressed]);
    expect(await idsFor(app, q('за\u0301мок'))).toEqual([plain, stressed]);
    expect(await idsFor(app, q('замо\u0300к'))).toEqual([plain, stressed]);
  });

  it('matches no post with a word made only of stress marks', async () => {
    await insertPost('sea', 'Calm water.');
    const app = setup();

    expect(await idsFor(app, q('\u0301'))).toEqual([]);
    expect(await idsFor(app, q('sea \u0301\u0300'))).toEqual([]);
  });

  it('keeps an accent typed as a separate mark', async () => {
    const accented = await insertPost(null, 'cafe\u0301');
    const plain = await insertPost(null, 'cafe');
    const app = setup();

    expect(await idsFor(app, q('café'))).toEqual([accented]);
    expect(await idsFor(app, q('cafe'))).toEqual([plain]);
  });

  it('keeps accents', async () => {
    const accented = await insertPost(null, 'café');
    await insertPost(null, 'cafe');

    expect(await idsFor(setup(), q('café'))).toEqual([accented]);
  });
});

describe('a cursor and the search', () => {
  async function cursorOf(app: ReturnType<typeof setup>, query: string): Promise<string> {
    const page = (await search(app, `${query}&limit=1`)).json<Page>();
    if (page.nextCursor === null) throw new Error(`no next page for ${query}`);
    return encodeURIComponent(page.nextCursor);
  }

  function expectCursorRejected(res: LightMyRequestResponse) {
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json<{ errors?: { field: string }[] }>().errors?.map((e) => e.field)).toEqual(['cursor']);
  }

  it('works only with the same q', async () => {
    await insertPost('sea trip', '');
    await insertPost('sea trip', '');
    const app = setup();
    const cursor = await cursorOf(app, 'q=sea');

    expect((await search(app, `q=sea&limit=1&cursor=${cursor}`)).statusCode).toBe(200);
    for (const other of ['q=trip&', 'q=Sea&', '']) {
      expectCursorRejected(await search(app, `${other}limit=1&cursor=${cursor}`));
    }
  });

  it('from a list without a search is rejected with one', async () => {
    await insertPost('sea', '');
    await insertPost('sea', '');
    const app = setup();
    const page = (await search(app, 'limit=1')).json<Page>();

    expectCursorRejected(await search(app, `q=sea&limit=1&cursor=${encodeURIComponent(page.nextCursor ?? '')}`));
  });
});
