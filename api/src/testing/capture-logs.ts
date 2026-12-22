/**
 * Collects the API's log lines in memory: pass `logger` to `buildApp`.
 * Pino writes one JSON line per entry; levels are 30 info, 40 warn, 50 error.
 */
export function captureLogs(level = 'info') {
  const lines: Record<string, unknown>[] = [];
  const stream = {
    write: (line: string) => {
      lines.push(JSON.parse(line) as Record<string, unknown>);
    },
  };
  const atLeast = (minimum: number) => lines.filter((line) => Number(line.level) >= minimum);
  return { logger: { level, stream }, lines, errorLines: () => atLeast(50), warnLines: () => atLeast(40) };
}
