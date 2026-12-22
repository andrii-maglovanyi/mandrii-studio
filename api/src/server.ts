import { buildApp } from './app.js';
import { readConfig } from './config.js';
import { loggerOptions } from './logging.js';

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

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close();
  });
}

await app.listen({ port, host });
