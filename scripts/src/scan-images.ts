/**
 * Which app images a security scan builds and scans. Building the worker image takes minutes, so
 * CI skips images a change cannot reach; the deploy scans every image it builds before pushing it.
 */
import { appOf, inputsOf, reaches } from './image-inputs.ts';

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
    const inputs = inputsOf(appOf(dockerfile));
    return !inputs || reaches(changed, inputs);
  });
}
