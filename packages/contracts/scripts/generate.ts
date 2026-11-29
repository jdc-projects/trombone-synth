import { writeFile } from 'node:fs/promises';

import { generatedDir, renderContracts } from './render.ts';

for (const [name, content] of Object.entries(await renderContracts())) {
  await writeFile(new URL(name, generatedDir), content);
}
