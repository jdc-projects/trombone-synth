import { mkdir, writeFile } from 'node:fs/promises';

import { createApp, createOpenApiDocument } from './app.ts';

const app = await createApp();
const out = new URL('../../../packages/contracts/generated/', import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(
  new URL('openapi.json', out),
  `${JSON.stringify(createOpenApiDocument(app), null, 2)}\n`,
);
await app.close();
