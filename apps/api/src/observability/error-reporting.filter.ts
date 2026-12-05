import {
  type ArgumentsHost,
  Catch,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { captureException } from '@trombone-synth/observability';

/**
 * A 503 the app expects at times and already knows the cause of, such as the listening test before
 * its pool is built or while an alerted outage lasts: not a fault to investigate.
 */
export class ExpectedUnavailable extends ServiceUnavailableException {}

/** Report the server's own faults to Sentry, then respond as Nest normally would. */
@Catch()
export class ErrorReportingFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    if (isServerFault(exception)) captureException(exception);
    super.catch(exception, host);
  }
}

/** Client mistakes are expected traffic, not errors to investigate. */
export function isServerFault(exception: unknown): boolean {
  if (exception instanceof ExpectedUnavailable) return false;
  if (exception instanceof HttpException) return exception.getStatus() >= 500;
  // Fastify's own request errors (bad JSON, oversized body) carry a 4xx status code.
  const status = (exception as { statusCode?: unknown } | null)?.statusCode;
  return typeof status !== 'number' || status >= 500;
}
