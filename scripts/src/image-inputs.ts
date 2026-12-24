/**
 * What each app image is built from. CI scans only the images a change reaches, and the deploy
 * rebuilds only those whose inputs differ from an image it has already pushed.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';

/** What goes into every image: what the build leaves out, and how it builds. */
const BUILD_INPUTS = ['.dockerignore', 'scripts/src/image-build.ts'];

/**
 * The deploy's own tooling, which changes no image's contents. The app images are cheap to
 * rebuild, so they are rebuilt and scanned with it; the worker is not, as a new worker image
 * means a new Runpod endpoint and a new listening pool rendered on paid GPUs.
 */
const TOOLING_INPUTS = [
  'scripts/src/tool.ts',
  // Which findings the scan accepts, and until when.
  '.trivyignore.yaml',
  'scripts/src/accepted-vulnerabilities.ts',
  // The scanners' images, among the other pinned images.
  'infra/images/pinned.dockerfile',
  'scripts/src/pinned-images.ts',
  'scripts/src/image-start.ts',
  'scripts/src/image-inputs.ts',
  'scripts/src/release.ts',
];
const WITHOUT_TOOLING = new Set(['model']);

/**
 * What each app's image is built from: files, or folders ending in `/`. The deployed models are
 * downloaded into apps/model/models/, which git ignores, as models.lock.json names them.
 */
const IMAGE_INPUTS: Record<string, string[]> = {
  api: [
    'apps/api/',
    'apps/model/models/',
    'models.lock.json',
    'recordings/test/',
    'packages/',
    'package.json',
    'package-lock.json',
    'turbo.json',
    '.nvmrc',
  ],
  web: ['apps/web/', 'packages/', 'package.json', 'package-lock.json', 'turbo.json', '.nvmrc'],
  // Only the schema the worker copies, so an API contract change does not rebuild it. Every
  // path its Dockerfile copies must be here (image-inputs.test.ts).
  model: [
    'apps/model/',
    'models.lock.json',
    'packages/contracts/generated/inference-request.schema.json',
  ],
};

/** The app a Dockerfile at apps/<app>/Dockerfile builds. */
export const appOf = (dockerfile: string) => path.basename(path.dirname(dockerfile));

/** Everything the app's image is built from, or undefined for an app not listed. */
export function inputsOf(app: string): string[] | undefined {
  const inputs = IMAGE_INPUTS[app];
  if (!inputs) return undefined;
  return [...BUILD_INPUTS, ...(WITHOUT_TOOLING.has(app) ? [] : TOOLING_INPUTS), ...inputs];
}

/** Whether any changed file is one of the inputs. */
export const reaches = (changed: string[], inputs: string[]) =>
  changed.some((file) =>
    inputs.some((input) => (input.endsWith('/') ? file.startsWith(input) : file === input)),
  );

/**
 * A short digest of the app's inputs, from `git ls-tree -r` output for them (mode, type, object
 * and path per file), which is the same whenever every input file is.
 */
export function inputsHash(app: string, listTree: (paths: string[]) => string): string {
  const inputs = inputsOf(app);
  if (!inputs) throw new Error(`No inputs are listed for ${app}`);
  const tree = listTree(inputs).split('\n').filter(Boolean).sort().join('\n');
  return createHash('sha256').update(`${app}\n${tree}`).digest('hex').slice(0, 16);
}
