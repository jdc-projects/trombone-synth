import type { FastifyRequest } from 'fastify';

/**
 * The client a limit counts against: the address the edge saw, which it appends last to
 * X-Forwarded-For. Earlier entries are whatever the client sent, so they are not trusted.
 */
export function client(request: FastifyRequest): string {
  const forwarded = request.headers['x-forwarded-for'];
  const chain = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',');
  return chain.at(-1)?.trim() || request.ip;
}
