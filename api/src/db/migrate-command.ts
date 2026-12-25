import { createMigrationDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';

export interface MigrateCommandOptions {
  databaseUrl: string;
  /** Tests only: fixture migrations. The command line always uses the real folder. */
  folder?: string;
  /** Tests only: where the bookkeeping tables live. */
  migrationTableSchema?: string;
  write: (text: string) => void;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * `npm run migrate`: applies pending migrations on the migration connection
 * (no statement timeout, 5 s lock timeout) and resolves to the exit code.
 * Messages come from Postgres and pg, which never include the password.
 */
export async function runMigrateCommand(options: MigrateCommandOptions): Promise<number> {
  const db = createMigrationDatabase(options.databaseUrl);
  try {
    const result = await migrateToLatest(db, {
      ...(options.folder !== undefined && { folder: options.folder }),
      ...(options.migrationTableSchema !== undefined && { migrationTableSchema: options.migrationTableSchema }),
    });
    if (!result.ok) {
      const which = result.failed === undefined ? 'Migrations' : `Migration ${result.failed}`;
      options.write(`${which} failed, nothing from this run was applied: ${messageOf(result.error)}\n`);
      return 1;
    }
    if (result.applied.length === 0) options.write('No pending migrations\n');
    for (const name of result.applied) options.write(`Applied ${name}\n`);
    return 0;
  } finally {
    await db.destroy();
  }
}
