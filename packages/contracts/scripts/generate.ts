import { mkdir, readFile, writeFile } from 'node:fs/promises';

import openapiTS, { astToString } from 'openapi-typescript';
import { z } from 'zod';

import { inferenceRequestSchema } from '../src/inference.ts';

const out = new URL('../generated/', import.meta.url);
await mkdir(out, { recursive: true });

// The Python worker validates against this, so the contract has one source.
await writeFile(
  new URL('inference-request.schema.json', out),
  `${JSON.stringify(z.toJSONSchema(inferenceRequestSchema), null, 2)}\n`,
);

const openapi = JSON.parse(await readFile(new URL('openapi.json', out), 'utf8')) as Parameters<
  typeof openapiTS
>[0];
await writeFile(new URL('openapi.d.ts', out), astToString(await openapiTS(openapi)));
