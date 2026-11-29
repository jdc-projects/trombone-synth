import 'reflect-metadata';

import {
  ConsoleLogger,
  type INestApplication,
  Logger,
  RequestMethod,
  StandardSchemaValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module.ts';
import { observeRequests } from './observability/observe-requests.ts';

/** Routing shared by the server and the tests, so both see the same URLs. */
export function configureApp(app: NestFastifyApplication): void {
  observeRequests(app);
  // Metrics stay outside /api so the edge never routes to them.
  app.setGlobalPrefix('api', { exclude: [{ path: 'metrics', method: RequestMethod.GET }] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}

export async function createApp(): Promise<NestFastifyApplication> {
  // Structured lines in deployment, readable ones on a laptop.
  Logger.overrideLogger(new ConsoleLogger({ json: process.env['NODE_ENV'] === 'production' }));
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  configureApp(app);
  return app;
}

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder().setTitle('Trombone Synth API').setVersion('1').build();
  return SwaggerModule.createDocument(app, config);
}
