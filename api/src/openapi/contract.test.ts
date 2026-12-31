import { readFile } from 'node:fs/promises';
import { Validator } from '@seriousme/openapi-schema-validator';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { PostStore } from '../posts/store.js';
import { contractProblems } from './completeness.js';
import { buildOpenApiDocument, type OpenApiDocument } from './document.js';
import { testAuth } from '../testing/auth.js';

const contractPath = new URL('../../openapi.yaml', import.meta.url);

let built: OpenApiDocument;

beforeAll(async () => {
  built = await buildOpenApiDocument();
});

describe('the OpenAPI document', () => {
  it('is a valid OpenAPI 3.1 document', async () => {
    expect(built.document.openapi).toBe('3.1.0');
    const result = await new Validator().validate(built.document);
    expect(result.errors).toBeUndefined();
    expect(result.valid).toBe(true);
  });

  it('would fail validation with a dangling $ref or a response without a description', async () => {
    // Pins the validator's behaviour the validity test relies on (spec: "Invalid document").
    const broken = {
      openapi: '3.1.0',
      info: { title: 't', version: '0' },
      paths: {
        '/a': { get: { responses: { 200: { description: 'ok', content: { 'application/json': { schema: { $ref: '#/components/schemas/Nope' } } } } } } },
        '/b': { get: { responses: { 200: {} } } },
      },
    };
    for (const document of [
      { ...broken, paths: { '/a': broken.paths['/a'] } },
      { ...broken, paths: { '/b': broken.paths['/b'] } },
    ]) {
      expect((await new Validator().validate(document)).valid).toBe(false);
    }
  });

  it('equals the committed api/openapi.yaml', async () => {
    const committed = await readFile(contractPath, 'utf8').catch(() => '');
    expect(built.yaml, 'api/openapi.yaml is out of date: run `npm run openapi -w api` and commit it').toBe(committed);
  });

  it('comes out the same on every build', async () => {
    const again = await buildOpenApiDocument();
    expect(again.yaml).toBe(built.yaml);
  });

  it('lists exactly the operations the API serves, and no HEAD', () => {
    const paths = built.document.paths as Record<string, Record<string, unknown>>;
    const operations = Object.entries(paths).flatMap(([path, item]) =>
      Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
    );
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(operations.toSorted(byName)).toEqual(
      [
        'GET /health',
        'GET /posts',
        'GET /posts/{slug}',
        'GET /tags',
        'GET /tags/{slug}/posts',
        'GET /studio/posts',
        'GET /studio/posts/counts',
        'POST /studio/posts',
        'GET /studio/posts/{id}',
        'PATCH /studio/posts/{id}',
        'DELETE /studio/posts/{id}',
        'PUT /studio/posts/{id}/publication',
        'DELETE /studio/posts/{id}/publication',
        'PUT /studio/posts/{id}/tags',
        'POST /contact',
        'POST /auth/sign-in-links',
        'POST /auth/sessions',
        'DELETE /auth/session',
      ].toSorted(byName),
    );
  });
});

/** The operation object for a method and path, failing the test when it's missing. */
function operation(method: string, path: string): Record<string, unknown> {
  const paths = built.document.paths as Record<string, Record<string, Record<string, unknown>> | undefined>;
  const found = paths[path]?.[method];
  if (!found) throw new Error(`The document has no ${method.toUpperCase()} ${path}.`);
  return found;
}

/** The JSON schema of one response's application/json content. */
function jsonSchemaOf(method: string, path: string, status: string): unknown {
  const responses = operation(method, path).responses as Record<string, { content?: Record<string, { schema?: unknown }> }>;
  return responses[status]?.content?.['application/json']?.schema;
}

function components(): Record<string, unknown> {
  return ((built.document.components as { schemas?: Record<string, unknown> } | undefined)?.schemas ?? {});
}

describe('named components', () => {
  it('names the owner post once and references it from both post responses', () => {
    expect(jsonSchemaOf('get', '/studio/posts/{id}', '200')).toEqual({ $ref: '#/components/schemas/Post' });
    expect(jsonSchemaOf('patch', '/studio/posts/{id}', '200')).toEqual({ $ref: '#/components/schemas/Post' });
  });

  it('references shared shapes inside other components', () => {
    const schemas = components() as Record<string, { properties?: Record<string, { items?: unknown }> } | undefined>;
    const itemsOf = (name: string, property: string) => schemas[name]?.properties?.[property]?.items;
    expect(itemsOf('StudioPostPage', 'items')).toEqual({ $ref: '#/components/schemas/StudioPostSummary' });
    expect(itemsOf('PostPage', 'items')).toEqual({ $ref: '#/components/schemas/PostSummary' });
    for (const name of ['Post', 'StudioPostSummary', 'PostSummary', 'PublicPost']) {
      expect(itemsOf(name, 'tags'), `${name}.tags`).toEqual({ $ref: '#/components/schemas/Tag' });
    }
  });

  it.each([
    ['post', '/studio/posts', 'NewPost'],
    ['patch', '/studio/posts/{id}', 'PostChanges'],
    ['put', '/studio/posts/{id}/tags', 'TagsUpdate'],
    ['post', '/contact', 'ContactMessage'],
  ])('names the request body of %s %s', (method, path, name) => {
    const body = operation(method, path).requestBody as { content?: Record<string, { schema?: unknown }> };
    expect(body.content?.['application/json']?.schema).toEqual({ $ref: `#/components/schemas/${name}` });
  });

  it('names the post counts and references them from their response', () => {
    expect(jsonSchemaOf('get', '/studio/posts/counts', '200')).toEqual({ $ref: '#/components/schemas/StudioPostCounts' });
    expect(components().StudioPostCounts).toEqual({
      type: 'object',
      properties: { draft: { type: 'integer' }, published: { type: 'integer' } },
      required: ['draft', 'published'],
      additionalProperties: false,
    });
  });

  it('keeps path and query parameters expanded', () => {
    const parameters = (method: string, path: string) =>
      (operation(method, path).parameters as { in: string; name: string; schema: unknown }[]).map((p) => ({
        in: p.in,
        name: p.name,
        isRef: '$ref' in (p.schema as object),
      }));
    expect(parameters('get', '/posts')).toEqual([
      { in: 'query', name: 'limit', isRef: false },
      { in: 'query', name: 'cursor', isRef: false },
    ]);
    expect(parameters('get', '/studio/posts/{id}')).toEqual([{ in: 'path', name: 'id', isRef: false }]);
    expect(parameters('get', '/studio/posts/counts')).toEqual([
      { in: 'query', name: 'tag', isRef: false },
      { in: 'query', name: 'q', isRef: false },
    ]);
    expect(parameters('get', '/studio/posts')).toEqual([
      { in: 'query', name: 'limit', isRef: false },
      { in: 'query', name: 'cursor', isRef: false },
      { in: 'query', name: 'status', isRef: false },
      { in: 'query', name: 'tag', isRef: false },
      { in: 'query', name: 'q', isRef: false },
      { in: 'query', name: 'sort', isRef: false },
      { in: 'query', name: 'order', isRef: false },
    ]);
  });

  it('names the default of each studio list parameter that has one', () => {
    const described = Object.fromEntries(
      (operation('get', '/studio/posts').parameters as { name: string; description?: string }[]).map((p) => [p.name, p.description]),
    );
    expect(described.limit).toContain('Default 20');
    expect(described.status).toContain('Default: every status');
    expect(described.tag).toContain('Default: any tags');
    expect(described.q).toContain('Default: no search');
    expect(described.sort).toContain('Default date');
    expect(described.order).toContain('Default desc');
  });

  it('leaves the public list parameters without the studio descriptions', () => {
    for (const p of operation('get', '/posts').parameters as { description?: string }[]) {
      expect(p.description).toBeUndefined();
    }
  });

  it('documents timestamps as date-time strings', () => {
    const schemas = components() as Record<string, { properties: Record<string, unknown> }>;
    const dateTime = { type: 'string', format: 'date-time' };
    const post = schemas.Post?.properties;
    expect(post?.createdAt).toEqual(dateTime);
    expect(post?.updatedAt).toEqual(dateTime);
    expect(post?.publishedAt).toEqual({ anyOf: [dateTime, { type: 'null' }] });
    expect(schemas.PostSummary?.properties.publishedAt).toEqual(dateTime);
    expect(schemas.PublicPost?.properties.publishedAt).toEqual(dateTime);
    const session = jsonSchemaOf('post', '/auth/sessions', '201') as { properties?: Record<string, unknown> } | undefined;
    expect(session?.properties?.expiresAt).toEqual(dateTime);
  });

  it('documents every post title as a string or null, and requires only the body on create', () => {
    const schemas = components() as Record<string, { properties: Record<string, { type?: unknown }>; required?: string[] }>;
    for (const name of ['Post', 'StudioPostSummary', 'NewPost', 'PostChanges', 'PostSummary', 'PublicPost']) {
      expect(schemas[name]?.properties.title?.type, name).toEqual(['string', 'null']);
    }
    expect(schemas.NewPost?.required).toEqual(['body']);
  });

  it('has exactly the components the contract names', () => {
    expect(Object.keys(components()).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'ContactMessage',
      'FieldError',
      'Health',
      'NewPost',
      'Post',
      'PostChanges',
      'PostPage',
      'PostSummary',
      'Problem',
      'PublicPost',
      'StudioPostCounts',
      'StudioPostPage',
      'StudioPostSummary',
      'Tag',
      'TagList',
      'TagsUpdate',
    ]);
  });
});

type Responses = Record<string, { description?: string; content?: unknown; headers?: Record<string, unknown> }>;

function responsesOf(method: string, path: string): Responses {
  return operation(method, path).responses as Responses;
}

describe('success responses', () => {
  it.each([
    ['delete', '/studio/posts/{id}', '204'],
    ['delete', '/studio/posts/{id}/publication', '204'],
    ['post', '/contact', '202'],
  ])('%s %s documents %s with no content and no 200', (method, path, status) => {
    const responses = responsesOf(method, path);
    expect(responses[status]).toBeDefined();
    expect(responses[status]?.content).toBeUndefined();
    expect(responses['200']).toBeUndefined();
  });

  it('documents 201 with the post and a Location header on POST /studio/posts', () => {
    expect(jsonSchemaOf('post', '/studio/posts', '201')).toEqual({ $ref: '#/components/schemas/Post' });
    expect(responsesOf('post', '/studio/posts')['201']?.headers).toHaveProperty('Location');
  });
});

/** The schema of one response's application/problem+json content. */
function problemSchemaOf(method: string, path: string, status: string): unknown {
  const responses = operation(method, path).responses as Record<string, { content?: Record<string, { schema?: unknown }> }>;
  return responses[status]?.content?.['application/problem+json']?.schema;
}

const problemRef = { $ref: '#/components/schemas/Problem' };

describe('error responses', () => {
  it('documents a default problem+json response on GET /posts/{slug}', () => {
    expect(problemSchemaOf('get', '/posts/{slug}', 'default')).toEqual(problemRef);
  });

  it.each([
    ['post', '/studio/posts'],
    ['patch', '/studio/posts/{id}'],
    ['put', '/studio/posts/{id}/tags'],
  ])('documents 400, 413 and 415 on %s %s', (method, path) => {
    for (const status of ['400', '413', '415']) {
      expect(problemSchemaOf(method, path, status), status).toEqual(problemRef);
    }
  });

  it('documents 404 where a post or tag can be missing', () => {
    const lookups: [string, string][] = [
      ['get', '/studio/posts/{id}'],
      ['patch', '/studio/posts/{id}'],
      ['delete', '/studio/posts/{id}'],
      ['put', '/studio/posts/{id}/publication'],
      ['delete', '/studio/posts/{id}/publication'],
      ['put', '/studio/posts/{id}/tags'],
      ['get', '/posts/{slug}'],
      ['get', '/tags/{slug}/posts'],
    ];
    for (const [method, path] of lookups) {
      expect(problemSchemaOf(method, path, '404'), `${method} ${path}`).toEqual(problemRef);
    }
  });

  it('documents 409 on the slug and tag writers', () => {
    for (const [method, path] of [
      ['post', '/studio/posts'],
      ['patch', '/studio/posts/{id}'],
      ['put', '/studio/posts/{id}/tags'],
    ] as const) {
      expect(problemSchemaOf(method, path, '409'), `${method} ${path}`).toEqual(problemRef);
    }
  });

  it('documents 400 for bad paging input on every paged list', () => {
    expect(problemSchemaOf('get', '/posts', '400')).toEqual(problemRef);
    expect(problemSchemaOf('get', '/tags/{slug}/posts', '400')).toEqual(problemRef);
    expect(problemSchemaOf('get', '/studio/posts', '400')).toEqual(problemRef);
  });

  it('documents 400 for bad filters on the post counts', () => {
    expect(problemSchemaOf('get', '/studio/posts/counts', '400')).toEqual(problemRef);
  });

  it('documents the contact form errors, with Retry-After on 429', () => {
    for (const status of ['400', '413', '415', '429', '503']) {
      expect(problemSchemaOf('post', '/contact', status), status).toEqual(problemRef);
    }
    expect(responsesOf('post', '/contact')['429']?.headers).toHaveProperty('Retry-After');
  });

  it('documents the sign-in link errors, with Retry-After on 429', () => {
    expect(responsesOf('post', '/auth/sign-in-links')['202']?.content).toBeUndefined();
    for (const status of ['400', '413', '415', '429', '503']) {
      expect(problemSchemaOf('post', '/auth/sign-in-links', status), status).toEqual(problemRef);
    }
    expect(responsesOf('post', '/auth/sign-in-links')['429']?.headers).toHaveProperty('Retry-After');
  });

  it('documents the session errors, and Cache-Control on the new session', () => {
    for (const status of ['400', '413', '415']) {
      expect(problemSchemaOf('post', '/auth/sessions', status), status).toEqual(problemRef);
    }
    expect(responsesOf('post', '/auth/sessions')['201']?.headers).toHaveProperty('Cache-Control');
  });

  it('references FieldError from Problem.errors', () => {
    const problem = components().Problem as { properties: { errors: { items: unknown } } };
    expect(problem.properties.errors.items).toEqual({ $ref: '#/components/schemas/FieldError' });
  });
});

describe('problem bodies sent through the documented schema', () => {
  it('keep every member of a route-decided 404', async () => {
    const store = { getPublishedPost: () => Promise.resolve(undefined) } as unknown as PostStore;
    const app = buildApp({ auth: testAuth(),  store });
    try {
      const res = await app.inject({ method: 'GET', url: '/posts/nothing' });
      expect(res.statusCode).toBe(404);
      expect(Object.keys(res.json<object>()).toSorted((a, b) => a.localeCompare(b))).toEqual([
        'detail',
        'instance',
        'requestId',
        'status',
        'title',
        'type',
      ]);
    } finally {
      await app.close();
    }
  });

  it('keep the errors list of a validation failure', async () => {
    // Validation fails before the handler, so the store is never reached.
    const app = buildApp({ auth: testAuth(),  store: {} as PostStore });
    try {
      const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { title: 'T', slug: 'Bad Slug', body: '' } });
      expect(res.statusCode).toBe(400);
      expect(res.json<{ errors: { field: string }[] }>().errors).toEqual([expect.objectContaining({ field: 'slug' })]);
    } finally {
      await app.close();
    }
  });

  it('still answer a server failure with a 500 problem', async () => {
    const store = { listPublishedPosts: () => Promise.reject(new Error('boom')) } as unknown as PostStore;
    const app = buildApp({ auth: testAuth(),  store });
    try {
      const res = await app.inject({ method: 'GET', url: '/posts' });
      expect(res.statusCode).toBe(500);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.json()).toMatchObject({ status: 500, instance: '/posts' });
    } finally {
      await app.close();
    }
  });
});

const ownerNote = "Intended for owner use; needs the owner's session.";

describe('operation names', () => {
  it.each([
    ['get', '/health', 'getHealth', 'health'],
    ['get', '/posts', 'listPosts', 'public'],
    ['get', '/posts/{slug}', 'getPost', 'public'],
    ['get', '/tags', 'listTags', 'public'],
    ['get', '/tags/{slug}/posts', 'listPostsWithTag', 'public'],
    ['get', '/studio/posts', 'listStudioPosts', 'studio'],
    ['get', '/studio/posts/counts', 'countStudioPosts', 'studio'],
    ['post', '/studio/posts', 'createPost', 'studio'],
    ['get', '/studio/posts/{id}', 'getStudioPost', 'studio'],
    ['patch', '/studio/posts/{id}', 'updatePost', 'studio'],
    ['delete', '/studio/posts/{id}', 'deletePost', 'studio'],
    ['put', '/studio/posts/{id}/publication', 'publishPost', 'studio'],
    ['delete', '/studio/posts/{id}/publication', 'unpublishPost', 'studio'],
    ['put', '/studio/posts/{id}/tags', 'setPostTags', 'studio'],
    ['post', '/contact', 'sendContactMessage', 'contact'],
    ['post', '/auth/sign-in-links', 'requestSignInLink', 'auth'],
    ['post', '/auth/sessions', 'createSession', 'auth'],
    ['delete', '/auth/session', 'endSession', 'auth'],
  ])('%s %s is %s, tagged %s, with a summary', (method, path, operationId, tag) => {
    const found = operation(method, path);
    expect(found.operationId).toBe(operationId);
    expect(found.tags).toEqual([tag]);
    expect(typeof found.summary === 'string' && found.summary.length > 0).toBe(true);
    if (tag === 'studio') expect(found.description).toContain(ownerNote);
  });
});

describe('the completeness check', () => {
  const ok = { description: 'Fine.' };
  const fallback = { description: 'Other.', content: { 'application/problem+json': { schema: problemRef } } };
  const named = { operationId: 'getX', tags: ['public'], summary: 'Read x' };
  const schemes = { components: { securitySchemes: { ownerSession: { type: 'http', scheme: 'bearer' } } } };
  /** One operation; each rule's fixture breaks only that rule. */
  const doc = (responses: Record<string, unknown>) => ({ ...schemes, paths: { '/x': { get: { ...named, responses } } } });
  const fine = { 200: ok, default: fallback };
  const docWith = (fields: Record<string, unknown>) => ({ ...schemes, paths: { '/x': { get: { ...named, ...fields, responses: fine } } } });
  const unauthorized = {
    description: 'No session.',
    content: { 'application/problem+json': { schema: problemRef } },
    headers: { 'WWW-Authenticate': { schema: { type: 'string' } } },
  };
  const owner = (fields: Record<string, unknown>, responses: Record<string, unknown> = { ...fine, 401: unauthorized }) => ({
    ...schemes,
    paths: { '/x': { get: { ...named, tags: ['studio'], description: ownerNote, ...fields, responses } } },
  });


  it('reports an operation with no 2xx response', () => {
    expect(contractProblems(doc({ 404: { description: 'Missing.' }, default: fallback }))).toEqual([
      'GET /x: no 2xx response',
    ]);
  });

  it("reports a response left with the generator's default description", () => {
    expect(contractProblems(doc({ 200: { description: 'Default Response' }, default: fallback }))).toEqual([
      'GET /x: response 200 has no description',
    ]);
  });

  it('reports an operation with no default problem+json response', () => {
    expect(contractProblems(doc({ 200: ok }))).toEqual(['GET /x: no default problem+json response']);
    const plainDefault = { description: 'Other.', content: { 'application/json': { schema: {} } } };
    expect(contractProblems(doc({ 200: ok, default: plainDefault }))).toEqual([
      'GET /x: no default problem+json response',
    ]);
  });

  it('reports a missing operationId', () => {
    expect(contractProblems(docWith({ operationId: undefined }))).toEqual(['GET /x: no operationId']);
  });

  it('reports a duplicate operationId, naming both routes', () => {
    const operation = { ...named, responses: fine };
    expect(contractProblems({ ...schemes, paths: { '/x': { get: operation }, '/y': { get: operation } } })).toEqual([
      'operationId getX is used by GET /x and GET /y',
    ]);
  });

  it('reports a missing or unknown tag', () => {
    const message = 'GET /x: needs exactly one tag of public, studio, auth, contact, health';
    expect(contractProblems(docWith({ tags: undefined }))).toEqual([message]);
    expect(contractProblems(docWith({ tags: ['admin'] }))).toEqual([message]);
    expect(contractProblems(docWith({ tags: ['public', 'studio'] }))).toEqual([message]);
  });

  it('reports a missing summary', () => {
    expect(contractProblems(docWith({ summary: undefined }))).toEqual(['GET /x: no summary']);
  });

  it('reports a studio operation without the owner note', () => {
    expect(contractProblems(owner({ security: [{ ownerSession: [] }], description: undefined }))).toEqual([
      'GET /x: studio operation without the owner note',
    ]);
  });

  it('reports security on an operation that is not an owner route', () => {
    expect(contractProblems(docWith({ security: [{ ownerSession: [] }] }))).toEqual([
      'GET /x: declares security but is not an owner route',
    ]);
  });

  it('reports an owner route without the session scheme', () => {
    expect(contractProblems(owner({}))).toEqual(['GET /x: owner route without the ownerSession security']);
  });

  it('reports an owner route without its 401 and WWW-Authenticate', () => {
    expect(contractProblems(owner({ security: [{ ownerSession: [] }] }, fine))).toEqual([
      'GET /x: owner route without a 401 problem+json with WWW-Authenticate',
    ]);
    const noHeader = { ...unauthorized, headers: undefined };
    expect(contractProblems(owner({ security: [{ ownerSession: [] }] }, { ...fine, 401: noHeader }))).toEqual([
      'GET /x: owner route without a 401 problem+json with WWW-Authenticate',
    ]);
  });

  it('accepts an owner route with the scheme and its 401', () => {
    expect(contractProblems(owner({ security: [{ ownerSession: [] }] }))).toEqual([]);
  });

  it('reports a document without the ownerSession bearer scheme', () => {
    const withoutSchemes = { ...owner({ security: [{ ownerSession: [] }] }), components: {} };
    expect(contractProblems(withoutSchemes)).toEqual(['the document has no ownerSession bearer scheme']);
  });

  it('finds nothing wrong with the real document', () => {
    expect(contractProblems(built.document)).toEqual([]);
  });
});

describe('the API', () => {
  it.each(['/openapi.json', '/openapi.yaml', '/documentation'])('does not serve the document at %s', async (url) => {
    // No request here reaches a store.
    const app = buildApp({ auth: testAuth(),  store: {} as PostStore });
    try {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    } finally {
      await app.close();
    }
  });
});
