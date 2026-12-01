/**
 * Which app images a security scan builds and scans. Building the worker image takes minutes, so
 * CI skips images a change cannot reach; the deploy still builds and scans every image before
 * pushing it.
 */
import path from 'node:path';

/** What every image is built from, besides its own inputs below. */
const SHARED_INPUTS = ['.dockerignore', 'scripts/src/tool.ts', 'scripts/src/image-start.ts'];

/** What each app's image is built from: files, or folders ending in `/`. */
const IMAGE_INPUTS: Record<string, string[]> = {
  api: [
    'apps/api/',
    'apps/model/models/',
    'packages/',
    'package.json',
    'package-lock.json',
    'turbo.json',
    '.nvmrc',
  ],
  web: ['apps/web/', 'packages/', 'package.json', 'package-lock.json', 'turbo.json', '.nvmrc'],
  model: ['apps/model/', 'packages/contracts/generated/'],
};

const reaches = (changed: string[], inputs: string[]) =>
  changed.some((file) =>
    inputs.some((input) => (input.endsWith('/') ? file.startsWith(input) : file === input)),
  );

/**
 * The Dockerfiles to scan, by `choice`: `all` (the default), `none`, or `changed:<commit>` for
 * those whose inputs differ from that commit. CI uses `none` on trunk, where the deploy follows,
 * and `changed:<base>` on a pull request. An image whose inputs are not listed, or a choice not
 * understood, is always scanned.
 */
export function selectImages(
  dockerfiles: string[],
  choice: string | undefined,
  changedSince: (commit: string) => string[],
): string[] {
  if (choice === 'none') return [];
  const base = /^changed:([0-9a-f]{7,40})$/.exec(choice ?? '')?.[1];
  if (!base) return dockerfiles;
  const changed = changedSince(base);
  return dockerfiles.filter((dockerfile) => {
    const inputs = IMAGE_INPUTS[path.basename(path.dirname(dockerfile))];
    return !inputs || reaches(changed, [...SHARED_INPUTS, ...inputs]);
  });
}
