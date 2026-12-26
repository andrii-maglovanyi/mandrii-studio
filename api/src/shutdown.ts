import type { FastifyInstance } from 'fastify';

export interface ShutdownOptions {
  /** Where SIGTERM and SIGINT come from: `process`, or an EventEmitter in tests. */
  signals: { on(event: 'SIGTERM' | 'SIGINT', listener: () => void): unknown };
  exit: (code: number) => void;
  /** How long requests in flight get to finish. */
  timeoutMs?: number;
}

/**
 * Graceful shutdown. On the first SIGTERM or SIGINT, `app.close()` stops
 * accepting connections and waits for requests in flight; then the process
 * exits 0. If they take longer than `timeoutMs`, it logs and exits 1 rather
 * than wait for the process manager's SIGKILL. A second signal exits 1 at
 * once (Ctrl+C twice). `exit` is called explicitly so a stray timer or
 * socket can't keep a stopped process alive.
 */
export interface Shutdown {
  /** True once a signal has started shutdown; startup checks it before each step. */
  started(): boolean;
}

export function handleShutdown(app: FastifyInstance, { signals, exit, timeoutMs = 10_000 }: ShutdownOptions): Shutdown {
  let shuttingDown = false;
  let deadline: NodeJS.Timeout | undefined;
  let exited = false;
  // The first outcome decides the exit code; anything after it is ignored.
  const exitOnce = (code: number) => {
    if (exited) return;
    exited = true;
    clearTimeout(deadline);
    exit(code);
  };

  const onSignal = (signal: 'SIGTERM' | 'SIGINT') => {
    if (shuttingDown) {
      app.log.error({ signal }, 'second signal, exiting now');
      exitOnce(1);
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');

    deadline = setTimeout(() => {
      app.log.error({ timeoutMs }, 'shutdown timed out');
      exitOnce(1);
    }, timeoutMs);

    app.close().then(
      () => {
        app.log.info('shut down');
        exitOnce(0);
      },
      (error: unknown) => {
        app.log.error({ err: error }, 'shutdown failed');
        exitOnce(1);
      },
    );
  };

  signals.on('SIGTERM', () => onSignal('SIGTERM'));
  signals.on('SIGINT', () => onSignal('SIGINT'));
  return { started: () => shuttingDown };
}
