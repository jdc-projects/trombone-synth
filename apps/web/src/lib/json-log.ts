import { format } from 'node:util';

const levels = { log: 'log', info: 'log', warn: 'warn', error: 'error' } as const;

/** One log line in the same shape the API writes. */
function jsonLine(level: string, args: unknown[]): string {
  return JSON.stringify({ level, timestamp: Date.now(), message: format(...args) });
}

/** Route console output, which is how Next logs, to stdout as JSON lines. */
export function installJsonConsole(
  target: Console = console,
  write: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): void {
  for (const [method, level] of Object.entries(levels)) {
    target[method as keyof typeof levels] = (...args: unknown[]) => {
      write(jsonLine(level, args));
    };
  }
}
