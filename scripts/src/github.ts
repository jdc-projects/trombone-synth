/** The GitHub release calls the training scripts make. */

interface Asset {
  name: string;
  /** `sha256:<hex>`, computed by GitHub on upload. */
  digest: string | null;
  url: string;
}

export interface Release {
  tag_name: string;
  prerelease: boolean;
  draft: boolean;
  published_at: string | null;
  html_url: string;
  assets: Asset[];
}

export interface GitHub {
  release(tag: string): Promise<Release | undefined>;
  releases(): Promise<Release[]>;
  asset(asset: Asset): Promise<Buffer>;
  /** Whether the token can see the repository at all: GitHub answers 404, not 403, when not. */
  readable(): Promise<boolean>;
}

/**
 * Without a token the calls are anonymous, which reads a public repository's releases within
 * GitHub's lower rate limit for unauthenticated clients.
 */
export function github(
  repository: string,
  token: string | undefined,
  fetcher: typeof fetch = fetch,
): GitHub {
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'X-GitHub-Api-Version': '2022-11-28',
  };

  async function call(
    url: string,
    accept = 'application/vnd.github+json',
    allowMissing = true,
  ): Promise<Response> {
    const response = await fetcher(url, {
      headers: { ...headers, Accept: accept },
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok && !(allowMissing && response.status === 404)) {
      throw new Error(`GitHub answered ${response.status.toString()} for ${url}`);
    }
    return response;
  }

  const api = `https://api.github.com/repos/${repository}`;
  return {
    async release(tag) {
      const response = await call(`${api}/releases/tags/${encodeURIComponent(tag)}`);
      return response.status === 404 ? undefined : ((await response.json()) as Release);
    },
    async releases() {
      // A missing repository is a 404 too, which must not read as "no releases".
      const response = await call(`${api}/releases?per_page=100`, undefined, false);
      return (await response.json()) as Release[];
    },
    async asset(asset) {
      const response = await call(asset.url, 'application/octet-stream', false);
      return Buffer.from(await response.arrayBuffer());
    },
    async readable() {
      return (await call(api)).ok;
    },
  };
}
