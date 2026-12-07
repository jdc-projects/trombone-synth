/** Images pinned in infra/images/pinned.dockerfile, where Dependabot keeps them current. */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { repoRoot } from './repo.ts';

/** Each `FROM <image> AS <name>` line's image, by name. */
export function parsePinned(text: string): Map<string, string> {
  const pinned = new Map<string, string>();
  for (const [, image, name] of text.matchAll(/^FROM (\S+) AS (\S+)$/gm)) {
    if (image && name) pinned.set(name, image);
  }
  return pinned;
}

let manifest: Map<string, string> | undefined;

/** The pinned image named `name`; throws if the manifest has none. */
export function pinnedImage(name: string): string {
  manifest ??= parsePinned(
    readFileSync(path.join(repoRoot, 'infra/images/pinned.dockerfile'), 'utf8'),
  );
  const image = manifest.get(name);
  if (!image) throw new Error(`infra/images/pinned.dockerfile pins no image named "${name}"`);
  return image;
}

/**
 * A Docker Hub image as pulled through mirror.gcr.io: the runners share one address and would hit
 * Docker Hub's pull limit. Images from other registries are returned unchanged.
 */
export function throughMirror(image: string): string {
  return image.startsWith('docker.io/')
    ? `mirror.gcr.io/${image.slice('docker.io/'.length)}`
    : image;
}
