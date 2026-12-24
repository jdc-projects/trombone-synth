/**
 * Which app images a security scan builds and scans. Building the worker image downloads gigabytes,
 * so a local scan builds none unless asked, and CI skips images a change cannot reach; the deploy
 * scans every image it builds before pushing it.
 */
import { appOf, inputsOf, reaches } from './image-inputs.ts';

/**
 * The Dockerfiles to scan, by `choice`: `none` (the default locally), `all` (the default in CI) or
 * `changed:<commit>` for those whose inputs differ from that commit, which CI uses with a pull
 * request's base. That scans an image whose inputs are not listed; a choice not understood scans all.
 */
export function selectImages(
  dockerfiles: string[],
  choice: string,
  changedSince: (commit: string) => string[],
): string[] {
  if (choice === 'none') return [];
  const base = /^changed:([0-9a-f]{7,40})$/.exec(choice)?.[1];
  if (!base) return dockerfiles;
  const changed = changedSince(base);
  return dockerfiles.filter((dockerfile) => {
    const inputs = inputsOf(appOf(dockerfile));
    return !inputs || reaches(changed, inputs);
  });
}
