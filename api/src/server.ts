import { buildApp } from './app.js';
import { readConfig } from './config.js';
import { loggerOptions } from './logging.js';
import { handleShutdown } from './shutdown.js';

const result = readConfig(process.env);
if (!result.ok) {
  // Plain text for the person reading a failed deploy. The logger isn't
  // built yet: its format depends on NODE_ENV, which may be the bad value.
  const lines = result.errors.map((error) => '  ' + error + '\n').join('');
  process.stderr.write(`Invalid configuration:\n${lines}`);
  process.exit(1);
}
const { mode, port, host, logLevel } = result.config;

const app = buildApp({ logger: loggerOptions(mode, logLevel) });

handleShutdown(app, { signals: process, exit: (code) => process.exit(code) });

try {
  await app.listen({ port, host });
} catch (error) {
  // For example EADDRINUSE: the port is taken. Never run half-started.
  app.log.error({ err: error }, 'could not listen');
  process.exit(1);
}
