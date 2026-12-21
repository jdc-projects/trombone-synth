import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketLifecycleConfigurationCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';

import { missing, s3Client, type StorageConfig } from '../storage/s3.ts';

/**
 * Finished renders, kept for good: a render is deterministic, so the same curves in the same voice
 * from the same model always sound the same. Each is `renders/<release tag>/<hash>.flac`, so a new
 * model misses every earlier render, and they go together when it is deployed.
 */
export interface RenderStore {
  /** Whether the render is kept; false as well when storage cannot be reached. */
  has(tag: string, hash: string): Promise<boolean>;
  /** The kept render's FLAC; undefined if it is not kept or cannot be read. */
  get(tag: string, hash: string): Promise<Buffer | undefined>;
  /** Keeps a render; false if storage cannot take it. */
  put(tag: string, hash: string, audio: Buffer): Promise<boolean>;
  /** Every render kept under the release, and when each was written; throws if storage cannot list. */
  list(tag: string): Promise<{ hash: string; storedAt: Date }[]>;
  /** Makes the bucket ready and deletes the renders of every release not in `deployed`. */
  prepare(deployed: string[]): Promise<void>;
}

const PREFIX = 'renders/';
/** Anything a deploy left behind (a release rolled back to, then away from) goes after this. */
const EXPIRY_DAYS = 90;
/** Storage is a speed-up: whether it keeps a render is asked for this long at most. */
const TIMEOUT_MS = 2000;
/**
 * Keeping a render or reading one it keeps, and each call readying storage at startup: longer, as
 * a busy store can take more than 2 s, a render not kept is paid for again when asked for again,
 * and one said to be kept has nowhere else to be read from.
 */
const SLOW_TIMEOUT_MS = 10_000;

const key = (tag: string, hash: string) => `${PREFIX}${tag}/${hash}.flac`;

/** RustFS, or any S3-compatible store, at `url`. */
export function renderStore(config: StorageConfig): RenderStore {
  const s3 = s3Client(config);
  const { bucket: Bucket } = config;
  const logger = new Logger('RenderStore');
  const options = () => ({ abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
  const slowOptions = () => ({ abortSignal: AbortSignal.timeout(SLOW_TIMEOUT_MS) });
  const unreachable = (what: string, error: unknown) => {
    logger.warn(`Render storage could not ${what}: ${String(error)}`);
  };

  async function createBucket(deadline = slowOptions()): Promise<void> {
    await s3.send(new CreateBucketCommand({ Bucket }), deadline).catch((error: unknown) => {
      const name = (error as { name?: string }).name;
      if (name !== 'BucketAlreadyOwnedByYou' && name !== 'BucketAlreadyExists') throw error;
    });
    await s3.send(
      new PutBucketLifecycleConfigurationCommand({
        Bucket,
        LifecycleConfiguration: {
          Rules: [
            {
              ID: 'expire-renders',
              Status: 'Enabled',
              Filter: { Prefix: PREFIX },
              Expiration: { Days: EXPIRY_DAYS },
            },
          ],
        },
      }),
      deadline,
    );
  }

  async function deleteRelease(prefix: string): Promise<void> {
    let token: string | undefined;
    do {
      const page = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }),
        slowOptions(),
      );
      const objects = (page.Contents ?? []).flatMap(({ Key }) => (Key ? [{ Key }] : []));
      if (objects.length > 0) {
        await s3.send(
          new DeleteObjectsCommand({ Bucket, Delete: { Objects: objects } }),
          slowOptions(),
        );
      }
      token = page.NextContinuationToken;
    } while (token);
  }

  return {
    async has(tag, hash) {
      try {
        await s3.send(new HeadObjectCommand({ Bucket, Key: key(tag, hash) }), options());
        return true;
      } catch (error) {
        if (!missing(error)) unreachable('be asked for a render', error);
        return false;
      }
    },

    async get(tag, hash) {
      try {
        const object = await s3.send(
          new GetObjectCommand({ Bucket, Key: key(tag, hash) }),
          slowOptions(),
        );
        return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : undefined;
      } catch (error) {
        if (!missing(error)) unreachable('read a render', error);
        return undefined;
      }
    },

    async put(tag, hash, audio) {
      // One deadline for the whole of it, the bucket made on the way included.
      const deadline = slowOptions();
      const put = () =>
        s3.send(
          new PutObjectCommand({
            Bucket,
            Key: key(tag, hash),
            Body: audio,
            ContentType: 'audio/flac',
          }),
          deadline,
        );
      try {
        await put().catch(async (error: unknown) => {
          // Storage that was down when the API started has no bucket yet.
          if ((error as { name?: string }).name !== 'NoSuchBucket') throw error;
          await createBucket(deadline);
          await put();
        });
        return true;
      } catch (error) {
        unreachable('keep a render', error);
        return false;
      }
    },

    async list(tag) {
      const prefix = `${PREFIX}${tag}/`;
      const renders: { hash: string; storedAt: Date }[] = [];
      let token: string | undefined;
      do {
        const page = await s3.send(
          new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }),
          slowOptions(),
        );
        for (const { Key, LastModified } of page.Contents ?? []) {
          if (Key?.endsWith('.flac') && LastModified) {
            renders.push({
              hash: Key.slice(prefix.length, -'.flac'.length),
              storedAt: LastModified,
            });
          }
        }
        token = page.NextContinuationToken;
      } while (token);
      return renders;
    },

    async prepare(deployed) {
      await createBucket();
      const releases = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix: PREFIX, Delimiter: '/' }),
        slowOptions(),
      );
      const stale = (releases.CommonPrefixes ?? [])
        .flatMap(({ Prefix }) => (Prefix ? [Prefix] : []))
        .filter((prefix) => !deployed.includes(prefix.slice(PREFIX.length, -1)));
      for (const prefix of stale) {
        await deleteRelease(prefix);
        logger.log(`Deleted the renders of ${prefix.slice(PREFIX.length, -1)}`);
      }
    },
  };
}
