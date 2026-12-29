import type { APIRequestContext } from '@playwright/test';
import { fakeApi } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

/** Every request the fake API has recorded so far. */
export async function recordedRequests(request: APIRequestContext): Promise<RecordedRequest[]> {
  const res = await request.get(`${fakeApi}/__requests`);
  return (await res.json()) as RecordedRequest[];
}

/** The method and path of each request to the actions API after the first `since` requests, such as `PUT /studio/posts/…/publication`. */
export async function actionRequestsSince(request: APIRequestContext, since: number): Promise<string[]> {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.path.startsWith('/actions/studio/'))
    .map((recorded) => `${recorded.method} ${recorded.path.slice('/actions'.length)}`);
}

/** The queries of the GET /studio/posts/counts requests recorded after the first `since` requests. */
export async function countQueriesSince(request: APIRequestContext, since: number): Promise<string[]> {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.path === '/studio/posts/counts')
    .map((recorded) => recorded.query);
}

/** The queries of the GET /studio/posts requests recorded after the first `since` requests. */
export async function listQueriesSince(request: APIRequestContext, since: number): Promise<string[]> {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.path === '/studio/posts')
    .map((recorded) => recorded.query);
}
