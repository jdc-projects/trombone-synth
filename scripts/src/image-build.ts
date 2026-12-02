/**
 * How every app image is built, by the deploy and by CI's scans alike.
 *
 * The runners start each job with an empty Docker, so without help every build starts from
 * nothing: the worker's 7 GB PyTorch layer gets a new digest each time and is uploaded again over
 * a slow link. Instead each pushed image carries its build cache inline and is also tagged
 * `cache`, and the next build reuses its unchanged layers. Downloading them is quick; their digests
 * stay the same, so the registry already has them and the push skips them.
 *
 * A reused layer never changes, so one that takes the OS's security fixes would keep the fixes of
 * the day it was first built. The date is passed as `OS_UPDATES`, which the Dockerfiles declare
 * just before taking them, so a build on a new day takes that day's. An app whose inputs have not
 * changed is not built at all (release.ts), so its image keeps the fixes of its last build.
 */

/** The tag the deploy moves to each image it pushes, for the next build to reuse. */
const CACHE_TAG = 'cache';

interface Build {
  dockerfile: string;
  tags: string[];
  labels?: Record<string, string>;
  /** The image whose layers to reuse, such as `ghcr.io/owner/repo/web:cache`; none builds afresh. */
  cacheFrom?: string;
  /** When the build runs; only its UTC date is used. */
  now?: Date;
}

/** Arguments for `docker` that build the image and load it into the local Docker. */
export function buildArgs({
  dockerfile,
  tags,
  labels = {},
  cacheFrom,
  now = new Date(),
}: Build): string[] {
  return [
    'build',
    '--load',
    '--file',
    dockerfile,
    '--build-arg',
    `OS_UPDATES=${now.toISOString().slice(0, 10)}`,
    ...Object.entries(labels).flatMap(([key, value]) => ['--label', `${key}=${value}`]),
    ...tags.flatMap((tag) => ['--tag', tag]),
    // Inline: the cache travels in the image itself, which the runners' Docker driver can write.
    ...(cacheFrom ? ['--cache-from', `type=registry,ref=${cacheFrom}`] : []),
    '--cache-to',
    'type=inline',
    '.',
  ];
}

/**
 * Where an app's cache image lives, given the image repository, such as `ghcr.io/owner/repo`;
 * none without one.
 */
export function cacheImage(repository: string, app: string): string;
export function cacheImage(repository: string | undefined, app: string): string | undefined;
export function cacheImage(repository: string | undefined, app: string): string | undefined {
  return repository ? `${repository.toLowerCase()}/${app}:${CACHE_TAG}` : undefined;
}
