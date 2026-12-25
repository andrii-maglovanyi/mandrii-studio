// Entry point of `npm run migrate`. Locally DATABASE_URL comes from the repo's
// .env (the script passes --env-file-if-exists); a value already set wins.
import { runMigrateCommand } from './migrate-command.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  process.stderr.write('DATABASE_URL is required.\n');
  process.exitCode = 1;
} else {
  process.exitCode = await runMigrateCommand({ databaseUrl, write: (text) => process.stdout.write(text) });
}
