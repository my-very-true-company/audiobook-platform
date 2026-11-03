import { Readable } from 'stream';

export interface StoredObjectInfo {
  size: number;
  contentType: string;
}

/**
 * Object storage for protected audio. Keys are internal identifiers and are
 * never returned to clients; access always goes through authorized,
 * short-lived playback grants.
 */
export abstract class ObjectStorage {
  abstract put(
    key: string,
    source: Readable | Buffer,
    size: number,
    contentType: string,
  ): Promise<void>;
  abstract get(key: string, range?: { start: number; end: number }): Promise<Readable>;
  abstract stat(key: string): Promise<StoredObjectInfo | null>;
  abstract delete(key: string): Promise<void>;
  /** Copies an object to a local file (used by the audio processor). */
  abstract download(key: string, toPath: string): Promise<void>;
  /**
   * Short-lived direct URL when the backend supports it (presigned). `null`
   * means the API streams the bytes itself.
   */
  abstract signedUrl(key: string, ttlSeconds: number): Promise<string | null>;
}
