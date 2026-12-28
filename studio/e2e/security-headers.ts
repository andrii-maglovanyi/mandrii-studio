import { expect, type APIResponse } from '@playwright/test';

/** The headers every studio response carries (studio-site spec, "Response headers"). */
export function expectSecurityHeaders(res: APIResponse) {
  const headers = res.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('same-origin');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-powered-by']).toBeUndefined();
}
