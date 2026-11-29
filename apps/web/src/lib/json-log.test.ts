import { describe, expect, it } from 'vitest';

import { installJsonConsole } from './json-log';

describe('installJsonConsole', () => {
  it('writes every console method as one JSON line', () => {
    const lines: string[] = [];
    const target = {} as Console;
    installJsonConsole(target, (line) => lines.push(line));

    target.info('listening on %d', 3000);
    target.error(new Error('boom\nwith a second line'));

    const [info, error] = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(info).toMatchObject({ level: 'log', message: 'listening on 3000' });
    expect(error).toMatchObject({ level: 'error' });
    expect(error?.['message']).toContain('with a second line');
    expect(lines[1]).not.toContain('\n');
  });
});
