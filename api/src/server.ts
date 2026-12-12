import { buildApp } from './app.js';

// `||`, not `??`: an empty PORT= would otherwise become port 0 (a random port).
const port = Number(process.env.PORT || 3000);
// Loopback by default: the write endpoints have no auth yet.
const host = process.env.HOST ?? '127.0.0.1';

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error(`PORT must be an integer from 0 to 65535, got "${process.env.PORT}".`);
}

const app = buildApp({ logger: true });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close();
  });
}

await app.listen({ port, host });
