import { buildApp } from './app.js';
import { readConfig } from './config.js';

const result = readConfig(process.env);
if (!result.ok) throw new Error(result.errors.join(' '));
const { port, host } = result.config;

const app = buildApp({ logger: true });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close();
  });
}

await app.listen({ port, host });
