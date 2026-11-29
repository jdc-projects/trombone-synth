// `output: 'standalone'` leaves static assets out of the server bundle.
import { cp } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const target = new URL('.next/standalone/apps/web/', root);

await cp(new URL('.next/static', root), new URL('.next/static', target), { recursive: true });
await cp(new URL('public', root), new URL('public', target), { recursive: true });
