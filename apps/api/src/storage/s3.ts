import { S3Client, S3ServiceException } from '@aws-sdk/client-s3';

/** RustFS, or any S3-compatible store: where it is, its bucket and its keys. */
export interface StorageConfig {
  url: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

/** The store at `STORAGE_URL`; null without one. */
export function storageFrom(env: Record<string, string | undefined>): StorageConfig | null {
  const url = env['STORAGE_URL'];
  if (!url) return null;
  return {
    url,
    bucket: env['STORAGE_BUCKET'] ?? 'trombone-synth',
    accessKey: env['STORAGE_ACCESS_KEY'] ?? '',
    secretKey: env['STORAGE_SECRET_KEY'] ?? '',
  };
}

/** A client of the store, which tries each request once: callers decide what a failure means. */
export function s3Client(config: StorageConfig): S3Client {
  return new S3Client({
    endpoint: config.url,
    // RustFS ignores the region, but the SDK signs with one.
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
    maxAttempts: 1,
  });
}

/** Whether the store answered that the object is not there. */
export const missing = (error: unknown): boolean =>
  error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;
