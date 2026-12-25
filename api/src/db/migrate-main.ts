// Entry point of `npm run migrate`. Locally DATABASE_URL comes from the repo's
// .env (the script passes --env-file-if-exists); a value already set wins.
import { checkDatabaseUrl } from '../config.js';
import { runMigrateCommand } from './migrate-command.js';

// The same check, and the same messages, as the API's startup.
const database = checkDatabaseUrl(process.env.DATABASE_URL);
if (!database.ok) {
  process.stderr.write(`${database.error}\n`);
  process.exitCode = 1;
} else {
  process.exitCode = await runMigrateCommand({ databaseUrl: database.url, write: (text) => process.stdout.write(text) });
}
