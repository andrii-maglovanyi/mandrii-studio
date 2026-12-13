import { buildApp } from './app.js';
import { readServerConfig } from './config.js';

const { port, host } = readServerConfig(process.env);

const app = buildApp({ logger: true });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close();
  });
}

await app.listen({ port, host });
