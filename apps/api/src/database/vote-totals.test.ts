import { describe, expect, it } from 'vitest';

import { isUnavailable } from './vote-totals.ts';

const driver = (kind: string) => ({
  code: 'P2010',
  meta: { driverAdapterError: { cause: { kind } } },
});

describe('isUnavailable', () => {
  it.each(['P1001', 'P1002', 'P1008', 'P1017', 'P2024'])(
    'counts Prisma %s as unavailable',
    (code) => {
      expect(isUnavailable({ code })).toBe(true);
    },
  );

  it.each(['DatabaseNotReachable', 'ConnectionClosed', 'SocketTimeout', 'TooManyConnections'])(
    'counts a driver error of kind %s as unavailable',
    (kind) => {
      expect(isUnavailable(driver(kind))).toBe(true);
    },
  );

  it.each([
    ['a missing table', driver('TableDoesNotExist')],
    ['another Prisma error', { code: 'P2002' }],
    ['a plain error', new Error('boom')],
    ['nothing', undefined],
    ['a string', 'P1001'],
  ])('counts %s as a fault, not an outage', (_, error) => {
    expect(isUnavailable(error)).toBe(false);
  });
});
