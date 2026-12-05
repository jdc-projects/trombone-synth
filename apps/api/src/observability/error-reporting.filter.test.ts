import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { ExpectedUnavailable, isServerFault } from './error-reporting.filter.ts';

describe('isServerFault', () => {
  it.each([
    ['an unexpected error', new Error('boom')],
    ['a thrown string', 'boom'],
    ['nothing at all', null],
    ['a 5xx HTTP exception', new ServiceUnavailableException()],
    ['a 500 status error', { statusCode: 500 }],
  ])('reports %s', (_, exception) => {
    expect(isServerFault(exception)).toBe(true);
  });

  it.each([
    ['a 4xx HTTP exception', new BadRequestException()],
    ['a Fastify request error', { statusCode: 413 }],
  ])('ignores %s', (_, exception) => {
    expect(isServerFault(exception)).toBe(false);
  });

  it('ignores a 503 the app expects', () => {
    expect(isServerFault(new ExpectedUnavailable('Not ready yet.'))).toBe(false);
  });
});
