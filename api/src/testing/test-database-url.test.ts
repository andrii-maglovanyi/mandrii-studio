import { describe, expect, it } from 'vitest';
import { checkTestDatabaseUrl } from './test-database-url.js';

const valid = 'postgres://mandrii:pw@127.0.0.1:5432/mandrii_test';

function errorOf(testUrl: string | undefined, appUrl?: string): string {
  const result = checkTestDatabaseUrl(testUrl, appUrl);
  if (result.ok) throw new Error(`expected a rejection, got ok for ${String(testUrl)}`);
  return result.error;
}

describe('checkTestDatabaseUrl', () => {
  it('rejects an unset value, naming TEST_DATABASE_URL', () => {
    expect(errorOf(undefined)).toContain('TEST_DATABASE_URL');
    expect(errorOf('')).toContain('TEST_DATABASE_URL');
  });

  it('rejects a database whose name does not end in _test', () => {
    expect(errorOf('postgres://mandrii:pw@127.0.0.1:5432/mandrii')).toContain('_test');
  });

  it.each([
    'postgres://mandrii:pw@127.0.0.1:5432/mandrii_test',
    'postgresql://mandrii:pw@[::1]:5432/mandrii_test',
    'postgres://mandrii:pw@localhost/mandrii_test',
  ])('accepts a test database on a loopback host: %s', (url) => {
    expect(checkTestDatabaseUrl(url, undefined)).toEqual({ ok: true, url });
  });

  it('rejects a host that is not loopback', () => {
    expect(errorOf('postgres://mandrii:pw@db.example.com:5432/mandrii_test')).toContain('loopback');
  });

  it('rejects the same host, port and database as DATABASE_URL, naming both variables', () => {
    const error = errorOf(valid, 'postgres://other:pw2@127.0.0.1:5432/mandrii_test');
    expect(error).toContain('TEST_DATABASE_URL');
    expect(error).toContain('DATABASE_URL and');
  });

  it('treats localhost and 127.0.0.1, and a missing port and 5432, as the same database', () => {
    expect(checkTestDatabaseUrl('postgres://u:p@localhost/mandrii_test', 'postgres://u:p@127.0.0.1:5432/mandrii_test').ok).toBe(false);
  });

  it('accepts a DATABASE_URL that names a different database', () => {
    expect(checkTestDatabaseUrl(valid, 'postgres://mandrii:pw@127.0.0.1:5432/mandrii').ok).toBe(true);
  });

  it('reads the database name from a URL with a query string', () => {
    expect(checkTestDatabaseUrl('postgres://u:p@127.0.0.1/mandrii_test?sslmode=disable', undefined).ok).toBe(true);
    expect(errorOf('postgres://u:p@127.0.0.1/mandrii?sslmode=disable&x=_test')).toContain('_test');
  });

  it('rejects values that are not postgres URLs, without quoting either value', () => {
    for (const bad of ['not a url s3cret', 'mysql://u:s3cret@127.0.0.1/mandrii_test']) {
      const error = errorOf(bad, 'postgres://u:app-s3cret@127.0.0.1/mandrii');
      expect(error).toContain('TEST_DATABASE_URL');
      expect(error).not.toContain('s3cret');
    }
  });

  it('never quotes either URL in any rejection', () => {
    const errors = [
      errorOf('postgres://u:s3cret@127.0.0.1/mandrii'),
      errorOf('postgres://u:s3cret@db.example.com/mandrii_test'),
      errorOf('postgres://u:s3cret@127.0.0.1/mandrii_test', 'postgres://u:app-s3cret@127.0.0.1/mandrii_test'),
    ];
    for (const error of errors) expect(error).not.toContain('s3cret');
  });
});
