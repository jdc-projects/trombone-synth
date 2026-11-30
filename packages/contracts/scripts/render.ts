import { readFile } from 'node:fs/promises';

import openapiTS, { astToString } from 'openapi-typescript';
import { z } from 'zod';

import { inferenceRequestSchema } from '../src/inference.ts';
import { manifestSchema, voiceManifestSchema } from '../src/manifest.ts';

export const generatedDir = new URL('../generated/', import.meta.url);

/** The generated files derived from the Zod schemas and the API's OpenAPI document. */
export async function renderContracts(): Promise<Record<string, string>> {
  const openapi = JSON.parse(
    await readFile(new URL('openapi.json', generatedDir), 'utf8'),
  ) as Parameters<typeof openapiTS>[0];

  return {
    // The Python worker validates against this, so the contract has one source.
    'inference-request.schema.json': `${JSON.stringify(z.toJSONSchema(inferenceRequestSchema), null, 2)}\n`,
    // Training checks the manifest it publishes against this.
    'manifest.schema.json': `${JSON.stringify(z.toJSONSchema(manifestSchema), null, 2)}\n`,
    'openapi.d.ts': astToString(await openapiTS(openapi)),
    // The data pipeline checks the voice statistics it measures against this. Refinements are
    // lost in JSON Schema, so it also checks those itself.
    'voice-manifest.schema.json': `${JSON.stringify(z.toJSONSchema(voiceManifestSchema), null, 2)}\n`,
  };
}
