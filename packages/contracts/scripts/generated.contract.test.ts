import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { format, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';

import { generatedDir, renderContracts } from './render.ts';

const rendered = Object.entries(await renderContracts());

describe('generated contracts', () => {
  it.each(rendered)('%s is up to date (run `npm run generate`)', async (name, content) => {
    const file = fileURLToPath(new URL(name, generatedDir));
    const options = await resolveConfig(file);

    expect(await readFile(file, 'utf8')).toBe(
      await format(content, { ...options, filepath: file }),
    );
  });
});
