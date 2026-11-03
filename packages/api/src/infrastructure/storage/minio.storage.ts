import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Client } from 'minio';
import { Readable } from 'stream';
import { appConfig } from 'src/core/config/app-config';
import { ObjectStorage, StoredObjectInfo } from './storage.port';

/** S3-compatible storage (MinIO). The bucket stays private; reads use presigned URLs. */
@Injectable()
export class MinioStorage extends ObjectStorage implements OnModuleInit {
  private readonly log = new Logger(MinioStorage.name);
  private readonly cfg = appConfig().storage.minio;
  private readonly client = new Client({
    endPoint: this.cfg.endPoint,
    port: this.cfg.port,
    useSSL: this.cfg.useSSL,
    accessKey: this.cfg.accessKey,
    secretKey: this.cfg.secretKey,
  });

  async onModuleInit() {
    try {
      const exists = await this.client.bucketExists(this.cfg.bucket);
      if (!exists) {
        await this.client.makeBucket(this.cfg.bucket);
        this.log.log(`bucket created: ${this.cfg.bucket}`);
      } else {
        this.log.log(`ready — bucket: ${this.cfg.bucket}`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(
        `MinIO unavailable at ${this.cfg.endPoint}:${this.cfg.port} (${msg}). ` +
          `Start it with \`yarn minio\` or \`yarn infra\`, and ensure MINIO_ACCESS_KEY/SECRET match MINIO_ROOT_*.`,
      );
    }
  }

  async put(key: string, source: Readable | Buffer, size: number, contentType: string) {
    const length = Buffer.isBuffer(source) ? source.length : size;
    await this.client.putObject(this.cfg.bucket, key, source, length, {
      'Content-Type': contentType,
    });
  }

  get(key: string, range?: { start: number; end: number }) {
    return range
      ? this.client.getPartialObject(this.cfg.bucket, key, range.start, range.end - range.start + 1)
      : this.client.getObject(this.cfg.bucket, key);
  }

  async stat(key: string): Promise<StoredObjectInfo | null> {
    try {
      const s = await this.client.statObject(this.cfg.bucket, key);
      const contentType = (s.metaData?.['content-type'] as string) ?? 'application/octet-stream';
      return { size: s.size, contentType };
    } catch {
      return null;
    }
  }

  async delete(key: string) {
    await this.client.removeObject(this.cfg.bucket, key);
  }

  async download(key: string, toPath: string) {
    await this.client.fGetObject(this.cfg.bucket, key, toPath);
  }

  signedUrl(key: string, ttlSeconds: number) {
    return this.client.presignedGetObject(this.cfg.bucket, key, ttlSeconds);
  }
}
