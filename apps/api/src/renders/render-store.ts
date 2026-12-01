import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketLifecycleConfigurationCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';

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
  /** Makes the bucket ready and deletes the renders of every release not in `deployed`. */
  prepare(deployed: string[]): Promise<void>;
}

export interface StorageConfig {
  url: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

const PREFIX = 'renders/';
/** Anything a deploy left behind (a release rolled back to, then away from) goes after this. */
const EXPIRY_DAYS = 90;
/** Storage is a speed-up: a request waits on it this long at most, then goes without. */
const TIMEOUT_MS = 2000;

const key = (tag: string, hash: string) => `${PREFIX}${tag}/${hash}.flac`;

const missing = (error: unknown) =>
  error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;

/** RustFS, or any S3-compatible store, at `url`. */
export function renderStore(config: StorageConfig): RenderStore {
  const s3 = new S3Client({
    endpoint: config.url,
    // RustFS ignores the region, but the SDK signs with one.
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
    maxAttempts: 1,
  });
  const { bucket: Bucket } = config;
  const logger = new Logger('RenderStore');
  const options = () => ({ abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
  const unreachable = (what: string, error: unknown) => {
    logger.warn(`Render storage could not ${what}: ${String(error)}`);
  };

  async function createBucket(): Promise<void> {
    await s3.send(new CreateBucketCommand({ Bucket }), options()).catch((error: unknown) => {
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
      options(),
    );
  }

  async function deleteRelease(prefix: string): Promise<void> {
    let token: string | undefined;
    do {
      const page = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }),
        options(),
      );
      const objects = (page.Contents ?? []).flatMap(({ Key }) => (Key ? [{ Key }] : []));
      if (objects.length > 0) {
        await s3.send(
          new DeleteObjectsCommand({ Bucket, Delete: { Objects: objects } }),
          options(),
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
          options(),
        );
        return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : undefined;
      } catch (error) {
        if (!missing(error)) unreachable('read a render', error);
        return undefined;
      }
    },

    async put(tag, hash, audio) {
      const put = () =>
        s3.send(
          new PutObjectCommand({
            Bucket,
            Key: key(tag, hash),
            Body: audio,
            ContentType: 'audio/flac',
          }),
          options(),
        );
      try {
        await put().catch(async (error: unknown) => {
          // Storage that was down when the API started has no bucket yet.
          if ((error as { name?: string }).name !== 'NoSuchBucket') throw error;
          await createBucket();
          await put();
        });
        return true;
      } catch (error) {
        unreachable('keep a render', error);
        return false;
      }
    },

    async prepare(deployed) {
      await createBucket();
      const releases = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix: PREFIX, Delimiter: '/' }),
        options(),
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
