import { type ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { captureException } from '@sentry/node';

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
  if (exception instanceof HttpException) return exception.getStatus() >= 500;
  // Fastify's own request errors (bad JSON, oversized body) carry a 4xx status code.
  const status = (exception as { statusCode?: unknown } | null)?.statusCode;
  return typeof status !== 'number' || status >= 500;
}
