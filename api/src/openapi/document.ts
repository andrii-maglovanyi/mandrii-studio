import { buildApp } from '../app.js';
import { turnstileTestSecrets } from '../config.js';
import type { ContactStore } from '../contact/store.js';
import type { PostStore } from '../posts/store.js';

/** The API's OpenAPI document, as an object and as the YAML written to api/openapi.yaml. */
export interface OpenApiDocument {
  document: Record<string, unknown>;
  yaml: string;
}

/** A store for an app that never handles a request: any call is a bug. */
function unusedStore<T extends object>(): T {
  return new Proxy({} as T, {
    get: (_target, name) => () => {
      throw new Error(`The document builder's store was called (${String(name)}).`);
    },
  });
}

/**
 * Builds the app the way production does, apart from the stores and the
 * contact settings, which only matter once a request runs (design.md §3).
 * Contact options are given so POST /contact is registered.
 */
export async function buildOpenApiDocument(): Promise<OpenApiDocument> {
  const app = buildApp({
    store: unusedStore<PostStore>(),
    contact: {
      store: unusedStore<ContactStore>(),
      config: { turnstileSecretKey: turnstileTestSecrets[0]! },
    },
  });
  try {
    await app.ready();
    return { document: app.swagger() as unknown as Record<string, unknown>, yaml: app.swagger({ yaml: true }) };
  } finally {
    await app.close();
  }
}
