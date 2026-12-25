import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Kysely } from 'kysely';
import { FileMigrationProvider, Migrator } from 'kysely/migration';

export type MigrateResult = { ok: true; applied: string[] } | { ok: false; error: unknown; failed?: string };

export interface MigrateOptions {
  /** Tests only: a folder of fixture migrations. */
  folder?: string;
  /** Tests only: where the bookkeeping tables live. */
  migrationTableSchema?: string;
}

export const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));

/**
 * Applies every pending migration in name order (design.md §4). On Postgres,
 * Kysely runs the whole batch in one transaction behind a database lock, so a
 * failure leaves nothing from this run applied. It also refuses to run when
 * an applied migration is missing or a new one sorts before an applied one.
 */
export async function migrateToLatest<DB>(db: Kysely<DB>, options: MigrateOptions = {}): Promise<MigrateResult> {
  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({ fs, path, migrationFolder: options.folder ?? migrationsFolder }),
    ...(options.migrationTableSchema !== undefined && { migrationTableSchema: options.migrationTableSchema }),
  });
  const { error, results = [] } = await migrator.migrateToLatest();
  if (error !== undefined) {
    const failed = results.find((result) => result.status === 'Error')?.migrationName;
    return { ok: false, error, ...(failed !== undefined && { failed }) };
  }
  return { ok: true, applied: results.map((result) => result.migrationName) };
}
