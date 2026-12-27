import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureLogs } from '../testing/capture-logs.js';
import { type Cleanup, startContactCleanup } from './cleanup.js';

const intervalMs = 1_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A store whose deleteExpired answers with the given counts in turn (0 once they run out). */
function storeAnswering(...counts: number[]) {
  const store = {
    calls: 0,
    deleteExpired: () => {
      store.calls += 1;
      return Promise.resolve(counts[store.calls - 1] ?? 0);
    },
  };
  return store;
}

/** A store whose deleteExpired takes `ms` of (fake) time and deletes nothing. */
function storeTaking(ms: number) {
  const store = {
    calls: 0,
    deleteExpired: () => {
      store.calls += 1;
      return new Promise<number>((resolve) => {
        setTimeout(() => {
          resolve(0);
        }, ms);
      });
    },
  };
  return store;
}

/** The production logger options, writing to memory. */
function logs() {
  const captured = captureLogs();
  return { log: Fastify({ logger: captured.logger }).log, lines: captured.lines };
}

let cleanup: Cleanup | undefined;
afterEach(async () => {
  // A run still in progress may be waiting on a fake timer (storeTaking):
  // stop cancels the next run, and running the pending timers lets that run end.
  const stopping = cleanup?.stop();
  await vi.runOnlyPendingTimersAsync();
  await stopping;
  cleanup = undefined;
});

describe('the contact cleanup', () => {
  it('runs once on start and again after each interval', async () => {
    const store = storeAnswering();
    cleanup = startContactCleanup({ store, log: logs().log, intervalMs });

    await vi.advanceTimersByTimeAsync(0);
    expect(store.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(intervalMs - 1);
    expect(store.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(intervalMs);
    expect(store.calls).toBe(3);
  });

  // The spec asks for a run at least once every 24 hours, so the gap is
  // measured from one run's start to the next, whatever a run takes.
  it('starts each run one interval after the previous run started, not after it finished', async () => {
    const store = storeTaking(300);
    cleanup = startContactCleanup({ store, log: logs().log, intervalMs });

    await vi.advanceTimersByTimeAsync(intervalMs - 1);
    expect(store.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(intervalMs);
    expect(store.calls).toBe(3);
  });

  it('starts the next run as soon as a run longer than the interval ends, never during it', async () => {
    const store = storeTaking(1_500);
    cleanup = startContactCleanup({ store, log: logs().log, intervalMs });

    await vi.advanceTimersByTimeAsync(1_499);
    expect(store.calls).toBe(1);
    // The run ends at 1 500 ms and the next one is a zero-delay timer, which
    // Node (and the fake clock) fires 1 ms later at the earliest.
    await vi.advanceTimersByTimeAsync(2);
    expect(store.calls).toBe(2);
  });

  it('runs every 24 hours by default', async () => {
    const store = storeAnswering();
    cleanup = startContactCleanup({ store, log: logs().log });

    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000 - 1);
    expect(store.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.calls).toBe(2);
  });

  it('logs one info line with the count when a run deletes messages', async () => {
    const { log, lines } = logs();
    cleanup = startContactCleanup({ store: storeAnswering(2), log, intervalMs });

    await vi.advanceTimersByTimeAsync(0);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 30, deleted: 2, msg: 'expired contact messages deleted' });
  });

  it('logs a failed run at error level and still runs at the next interval', async () => {
    const { log, lines } = logs();
    let calls = 0;
    const store = {
      deleteExpired: () => {
        calls += 1;
        if (calls === 1) return Promise.reject(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }));
        return Promise.resolve(1);
      },
    };
    cleanup = startContactCleanup({ store, log, intervalMs });

    await vi.advanceTimersByTimeAsync(0);
    expect(lines).toMatchObject([{ level: 50, msg: 'contact cleanup failed', err: { code: 'ECONNREFUSED' } }]);

    await vi.advanceTimersByTimeAsync(intervalMs);
    expect(calls).toBe(2);
    expect(lines[1]).toMatchObject({ level: 30, deleted: 1 });
  });

  it('stop waits for a run in progress, and no run starts after it', async () => {
    let calls = 0;
    let finish: (count: number) => void = () => {};
    const store = {
      deleteExpired: () => {
        calls += 1;
        return new Promise<number>((resolve) => {
          finish = resolve;
        });
      },
    };
    const started = startContactCleanup({ store, log: logs().log, intervalMs });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);

    let stopped = false;
    const stopping = started.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    finish(0);
    await stopping;
    expect(stopped).toBe(true);
    await vi.advanceTimersByTimeAsync(intervalMs * 3);
    expect(calls).toBe(1);
  });

  it('no run starts after stop between runs', async () => {
    const store = storeAnswering();
    const started = startContactCleanup({ store, log: logs().log, intervalMs });
    await vi.advanceTimersByTimeAsync(0);

    await started.stop();
    await vi.advanceTimersByTimeAsync(intervalMs * 3);

    expect(store.calls).toBe(1);
  });

  it('logs nothing when a run deletes nothing', async () => {
    const { log, lines } = logs();
    const store = storeAnswering(0);
    cleanup = startContactCleanup({ store, log, intervalMs });

    await vi.advanceTimersByTimeAsync(0);

    expect(store.calls).toBe(1);
    expect(lines).toEqual([]);
  });
});
