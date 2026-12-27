import type { FastifyBaseLogger } from 'fastify';
import type { ExpiredMessageStore } from './store.js';

export interface CleanupOptions {
  store: ExpiredMessageStore;
  log: FastifyBaseLogger;
  /** Time from the start of one run to the start of the next; 24 hours by default. */
  intervalMs?: number;
}

export interface Cleanup {
  /** Stops scheduling runs and resolves once a run in progress has finished. */
  stop(): Promise<void>;
}

/**
 * Deletes expired contact messages (design.md §3): once now, then each
 * `intervalMs` after the previous run started, so the spec's "at least once
 * every 24 hours" holds however long a run takes. A chain of timeouts, unlike
 * setInterval, never starts a run while the last one is still going: a run
 * longer than the interval is followed by the next one as soon as it ends.
 * The timer is unref'd, so it never keeps a stopped process alive.
 */
export function startContactCleanup({ store, log, intervalMs = 24 * 60 * 60 * 1000 }: CleanupOptions): Cleanup {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const run = async () => {
    // A monotonic clock, so a change to the system clock can't move the next run.
    const startedAt = performance.now();
    try {
      const deleted = await store.deleteExpired();
      // The count only: never a name, email or message.
      if (deleted > 0) log.info({ deleted }, 'expired contact messages deleted');
    } catch (error) {
      // Database down or a statement timeout: the next run tries again, a day
      // later changes nothing for retention. logging.ts redacts row detail.
      log.error({ err: error }, 'contact cleanup failed');
    }
    if (stopped) return;
    // One interval after this run started; at once if the run took longer.
    const waitMs = Math.max(0, intervalMs - (performance.now() - startedAt));
    timer = setTimeout(() => {
      current = run();
    }, waitMs).unref();
  };

  // The run in progress, or the last one, which has settled: run never rejects.
  let current = run();
  return {
    stop: async () => {
      stopped = true;
      clearTimeout(timer);
      await current;
    },
  };
}
