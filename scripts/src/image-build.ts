/**
 * How every app image is built, by the deploy and by CI's scans alike.
 *
 * The runners start each job with an empty Docker, so without help every build starts from
 * nothing: the worker's 7 GB PyTorch layer gets a new digest each time and is uploaded again over
 * a slow link. Instead each pushed image carries its build cache inline and is also tagged
 * `cache`, and the next build reuses its unchanged layers. Downloading them is quick; their digests
 * stay the same, so the registry already has them and the push skips them.
 */

/** The tag the deploy moves to each image it pushes, for the next build to reuse. */
const CACHE_TAG = 'cache';

interface Build {
  dockerfile: string;
  tags: string[];
  labels?: Record<string, string>;
  /** The image whose layers to reuse, such as `ghcr.io/owner/repo/web:cache`; none builds afresh. */
  cacheFrom?: string;
}

/** Arguments for `docker` that build the image and load it into the local Docker. */
export function buildArgs({ dockerfile, tags, labels = {}, cacheFrom }: Build): string[] {
  return [
    'build',
    '--load',
    '--file',
    dockerfile,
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
