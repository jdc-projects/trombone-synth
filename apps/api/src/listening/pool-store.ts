import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3';

import { missing, s3Client, type StorageConfig } from '../storage/s3.ts';
import { poolSchema, type Pool } from './pool.ts';

/**
 * The listening test's pools: `listening/<key>/<clip>.flac` for each clip and
 * `listening/<key>/pool.json`, written last, for what made each. A pool is rebuilt from the
 * models whenever it is missing, so the store need not be backed up.
 */
export interface PoolStore {
  /** The pool, or undefined until it is built. */
  pool(key: string): Promise<Pool | undefined>;
  /** A clip's FLAC, or undefined if the pool has no such clip. */
  clip(key: string, id: string): Promise<Buffer | undefined>;
  putClip(key: string, id: string, audio: Buffer): Promise<void>;
  /** Completes a pool: its clips must all be put first. */
  putPool(pool: Pool): Promise<void>;
  /** Deletes every pool but those named, and those written to less than `graceMs` ago. */
  prune(keep: string[], graceMs: number, now?: number): Promise<string[]>;
}

const PREFIX = 'listening/';
const MANIFEST = 'pool.json';
/** The build can wait on storage; a request should not wait long. */
const TIMEOUT_MS = 10_000;

export function poolStore(config: StorageConfig): PoolStore {
  const s3 = s3Client(config);
  const { bucket: Bucket } = config;
  const options = () => ({ abortSignal: AbortSignal.timeout(TIMEOUT_MS) });

  async function get(Key: string): Promise<Buffer | undefined> {
    try {
      const object = await s3.send(new GetObjectCommand({ Bucket, Key }), options());
      return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : undefined;
    } catch (error) {
      if (missing(error) || (error as { name?: string }).name === 'NoSuchBucket') return undefined;
      throw error;
    }
  }

  async function put(Key: string, Body: Buffer | string, ContentType: string): Promise<void> {
    const send = () => s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }), options());
    await send().catch(async (error: unknown) => {
      // Storage that has never kept anything has no bucket yet.
      if ((error as { name?: string }).name !== 'NoSuchBucket') throw error;
      await s3.send(new CreateBucketCommand({ Bucket }), options()).catch((cause: unknown) => {
        const name = (cause as { name?: string }).name;
        if (name !== 'BucketAlreadyOwnedByYou' && name !== 'BucketAlreadyExists') throw cause;
      });
      await send();
    });
  }

  async function list(Prefix: string, Delimiter?: string) {
    const pages = [];
    let ContinuationToken: string | undefined;
    do {
      const page = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix, Delimiter, ContinuationToken }),
        options(),
      );
      pages.push(page);
      ContinuationToken = page.NextContinuationToken;
    } while (ContinuationToken);
    return {
      folders: pages.flatMap(({ CommonPrefixes = [] }) => CommonPrefixes.map(({ Prefix: p }) => p)),
      objects: pages.flatMap(({ Contents = [] }) => Contents),
    };
  }

  return {
    async pool(key) {
      const bytes = await get(`${PREFIX}${key}/${MANIFEST}`);
      return bytes ? poolSchema.parse(JSON.parse(bytes.toString('utf8'))) : undefined;
    },

    clip(key, id) {
      return get(`${PREFIX}${key}/${id}.flac`);
    },

    putClip(key, id, audio) {
      return put(`${PREFIX}${key}/${id}.flac`, audio, 'audio/flac');
    },

    putPool(pool) {
      return put(`${PREFIX}${pool.key}/${MANIFEST}`, JSON.stringify(pool), 'application/json');
    },

    async prune(keep, graceMs, now = Date.now()) {
      const pruned: string[] = [];
      for (const folder of (await list(PREFIX, '/')).folders) {
        const key = folder?.slice(PREFIX.length, -1);
        if (!folder || !key || keep.includes(key)) continue;
        const { objects } = await list(folder);
        // A pool still being built is still being written, and one just replaced may still be
        // heard; one abandoned halfway goes like any other.
        const newest = Math.max(
          ...objects.map(({ LastModified }) => LastModified?.getTime() ?? now),
        );
        if (now - newest < graceMs) continue;
        for (let start = 0; start < objects.length; start += 1000) {
          const batch = objects
            .slice(start, start + 1000)
            .flatMap(({ Key }) => (Key ? [{ Key }] : []));
          await s3.send(
            new DeleteObjectsCommand({ Bucket, Delete: { Objects: batch } }),
            options(),
          );
        }
        pruned.push(key);
      }
      return pruned;
    },
  };
}
