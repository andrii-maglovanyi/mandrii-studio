import type { APIRequestContext } from '@playwright/test';
import { fakeApi } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

/** Every request the fake API has recorded so far. */
export async function recordedRequests(request: APIRequestContext): Promise<RecordedRequest[]> {
  const res = await request.get(`${fakeApi}/__requests`);
  return (await res.json()) as RecordedRequest[];
}
