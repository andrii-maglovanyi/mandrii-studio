import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testDatabase, testDatabaseUrl } from '../testing/database.js';
import { runMigrateCommand } from './migrate-command.js';

const run = promisify(execFile);
const schema = 'migrator_test';
const fixtures = (name: string) => fileURLToPath(new URL(`./migrate-fixtures/${name}`, import.meta.url));
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

beforeEach(async () => {
  await sql`DROP SCHEMA IF EXISTS migrator_test CASCADE`.execute(testDatabase());
  await sql`CREATE SCHEMA migrator_test`.execute(testDatabase());
});

afterAll(async () => {
  await sql`DROP SCHEMA IF EXISTS migrator_test CASCADE`.execute(testDatabase());
});

async function command(folder: string, databaseUrl = testDatabaseUrl()) {
  let output = '';
  const code = await runMigrateCommand({
    databaseUrl,
    folder: fixtures(folder),
    migrationTableSchema: schema,
    write: (text) => {
      output += text;
    },
  });
  return { code, output };
}

describe('runMigrateCommand', () => {
  it('writes each applied migration and resolves 0', async () => {
    const { code, output } = await command('ordered');
    expect(code).toBe(0);
    expect(output).toBe('Applied 0001-create-a\nApplied 0002-insert-into-a\n');
  });

  it('says so when nothing is pending', async () => {
    await command('ordered');
    expect(await command('ordered')).toEqual({ code: 0, output: 'No pending migrations\n' });
  });

  it('resolves 1 and names the migration that failed', async () => {
    const { code, output } = await command('failing');
    expect(code).toBe(1);
    expect(output).toContain('0002-broken');
    expect(output).not.toContain('Applied');
  });

  it('runs migrations with no statement timeout and a 5 s lock timeout', async () => {
    await command('settings');
    const { rows } = await sql`SELECT * FROM migrator_test.settings`.execute(testDatabase());
    expect(rows).toEqual([{ statement_timeout: '0', lock_timeout: '5s' }]);
  });

  it('resolves 1 for an unreachable database without writing the password', async () => {
    const { code, output } = await command('ordered', 'postgres://mandrii:s3cret-pw@127.0.0.1:1/mandrii_test');
    expect(code).toBe(1);
    expect(output).not.toBe('');
    expect(output).not.toContain('s3cret-pw');
  });
});

describe('npm run migrate', () => {
  const env = (databaseUrl: string) => ({ PATH: process.env.PATH ?? '', DATABASE_URL: databaseUrl });

  it('reports nothing pending on the test database, which global setup migrated', async () => {
    const { stdout } = await run('npm', ['run', '--silent', 'migrate'], { cwd: repoRoot, env: env(testDatabaseUrl()) });
    expect(stdout).toContain('No pending migrations');
  });

  it('exits 1 for a DATABASE_URL that is not a postgres URL, naming it without quoting it', async () => {
    const failure = await run('npm', ['run', '--silent', 'migrate'], {
      cwd: repoRoot,
      env: env('mysql://mandrii:s3cret-pw@127.0.0.1/mandrii'),
    }).then(
      () => undefined,
      (error: unknown) => error as { code: number; stdout: string; stderr: string },
    );
    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toContain('DATABASE_URL must be a postgres:// or postgresql:// URL.');
    expect(`${failure?.stdout}${failure?.stderr}`).not.toContain('s3cret-pw');
  });

  it('exits 1 for an unreachable database without printing the password', async () => {
    const failure = await run('npm', ['run', '--silent', 'migrate'], {
      cwd: repoRoot,
      env: env('postgres://mandrii:s3cret-pw@127.0.0.1:1/mandrii'),
    }).then(
      () => undefined,
      (error: unknown) => error as { code: number; stdout: string; stderr: string },
    );
    expect(failure?.code).toBe(1);
    expect(`${failure?.stdout}${failure?.stderr}`).not.toContain('s3cret-pw');
  });
});
