import type { LogLevel } from '../config.js';
import { loggerOptions } from '../logging.js';

/**
 * Collects the API's log lines in memory: pass `logger` to `buildApp`.
 * Pino writes one JSON line per entry; levels are 30 info, 40 warn, 50 error.
 */
export function captureLogs(level: LogLevel = 'info') {
  const lines: Record<string, unknown>[] = [];
  const stream = {
    write: (line: string) => {
      lines.push(JSON.parse(line) as Record<string, unknown>);
    },
  };
  const atLeast = (minimum: number) => lines.filter((line) => Number(line.level) >= minimum);
  // The production options (redaction, serializers), writing to memory.
  return { logger: { ...loggerOptions('production', level), stream }, lines, errorLines: () => atLeast(50), warnLines: () => atLeast(40) };
}
