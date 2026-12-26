import net from 'node:net';

/**
 * A TCP proxy to the test database that can go silent: while frozen, bytes
 * from clients are dropped, so a query on an already open connection never
 * reaches Postgres and never gets an answer, like a network that stops
 * delivering. `url` is the test URL pointed at the proxy.
 */
export async function freezableProxy(targetUrl: string) {
  const target = new URL(targetUrl);
  let frozen = false;
  let connections = 0;
  const sockets = new Set<net.Socket>();

  const server = net.createServer((client) => {
    connections += 1;
    const upstream = net.connect(Number(target.port || 5432), target.hostname);
    sockets.add(client).add(upstream);
    client.on('data', (chunk) => {
      if (!frozen) upstream.write(chunk);
    });
    upstream.on('data', (chunk) => client.write(chunk));
    const close = () => {
      client.destroy();
      upstream.destroy();
    };
    client.on('close', close).on('error', close);
    upstream.on('close', close).on('error', close);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  const url = new URL(targetUrl);
  url.hostname = '127.0.0.1';
  url.port = String(port);

  return {
    url: url.href,
    freeze: () => (frozen = true),
    thaw: () => (frozen = false),
    /** Connections opened through the proxy so far. */
    connections: () => connections,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
