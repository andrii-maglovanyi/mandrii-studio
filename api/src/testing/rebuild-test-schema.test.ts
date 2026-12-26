import { beforeEach, describe, expect, it } from 'vitest';
import { createMigrationDatabase } from '../db/database.js';
import { resetDatabase, testDatabase, testDatabaseUrl } from './database.js';
import { describeSetupError, rebuildTestSchema } from './rebuild-test-schema.js';

beforeEach(resetDatabase);

describe('rebuildTestSchema', () => {
  it('drops nothing when the connected database is not the one the URL check approved', async () => {
    await testDatabase().insertInto('posts').values({ slug: 'kept', title: 'Kept' }).execute();
    const db = createMigrationDatabase(testDatabaseUrl());
    try {
      await expect(rebuildTestSchema(db, 'some_other_test')).rejects.toThrow(/connected to a different database/);
    } finally {
      await db.destroy();
    }
    const rows = await testDatabase().selectFrom('posts').select('slug').execute();
    expect(rows).toEqual([{ slug: 'kept' }]);
  });
});

describe('describeSetupError', () => {
  it('says how to start the database when the connection is refused', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
    expect(describeSetupError(error)).toContain("Can't reach the test database");
  });

  it('says the volume predates the init script when the database is missing', () => {
    expect(describeSetupError(Object.assign(new Error('x'), { code: '3D000' }))).toContain('does not exist');
  });

  it('names the error code when the message is empty, as with an AggregateError', () => {
    // Node raises AggregateError (empty message) when both 127.0.0.1 and ::1 refuse.
    const error = Object.assign(new AggregateError([], ''), { code: 'ECONNREFUSED' });
    expect(describeSetupError(error)).toBe(
      "Can't reach the test database (ECONNREFUSED). Start it with `docker compose up -d --wait`.",
    );
  });

  it.each([
    ['42501', 'permission denied for schema public'],
    ['55P03', 'canceling statement due to lock timeout'],
  ])('names a %s error as a setup failure, not an unreachable database', (code, text) => {
    const message = describeSetupError(Object.assign(new Error(text), { code }));
    expect(message).not.toContain("Can't reach");
    expect(message).toBe(`Rebuilding the test database failed (${text}).`);
  });
});
