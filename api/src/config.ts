export interface ServerConfig {
  port: number;
  host: string;
}

/**
 * Reads PORT and HOST. Empty values count as unset: `PORT=` would otherwise
 * become port 0 (a random port) and `HOST=` would listen on all interfaces.
 * Loopback is the default because the write endpoints have no auth yet.
 */
export function readServerConfig(env: Record<string, string | undefined>): ServerConfig {
  const rawPort = env.PORT || '3000';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be an integer from 0 to 65535, got "${rawPort}".`);
  }
  return { port, host: env.HOST || '127.0.0.1' };
}
