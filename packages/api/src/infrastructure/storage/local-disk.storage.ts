import { Injectable } from '@nestjs/common';
import { createReadStream, createWriteStream, existsSync, promises as fs } from 'fs';
import { dirname, join, resolve, sep } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { appConfig } from 'src/core/config/app-config';
import { ObjectStorage, StoredObjectInfo } from './storage.port';

/** Mock/dev storage on the local disk. Nothing in it is web-accessible. */
@Injectable()
export class LocalDiskStorage extends ObjectStorage {
  private readonly root = resolve(process.cwd(), appConfig().storage.localDir);

  private path(key: string) {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error('invalid storage key');
    return p;
  }

  async put(key: string, source: Readable | Buffer, _size: number, contentType: string) {
    const p = this.path(key);
    await fs.mkdir(dirname(p), { recursive: true });
    if (Buffer.isBuffer(source)) await fs.writeFile(p, source);
    else await pipeline(source, createWriteStream(p));
    await fs.writeFile(`${p}.meta`, JSON.stringify({ contentType }));
  }

  get(key: string, range?: { start: number; end: number }) {
    return Promise.resolve(createReadStream(this.path(key), range) as Readable);
  }

  async stat(key: string): Promise<StoredObjectInfo | null> {
    const p = this.path(key);
    if (!existsSync(p)) return null;
    const s = await fs.stat(p);
    let contentType = 'application/octet-stream';
    try {
      const meta = JSON.parse(await fs.readFile(`${p}.meta`, 'utf8')) as StoredObjectInfo;
      contentType = meta.contentType;
    } catch {
      // no metadata file
    }
    return { size: s.size, contentType };
  }

  async delete(key: string) {
    await fs.rm(this.path(key), { force: true });
    await fs.rm(`${this.path(key)}.meta`, { force: true });
  }

  async download(key: string, toPath: string) {
    await fs.mkdir(dirname(toPath), { recursive: true });
    await fs.copyFile(this.path(key), toPath);
  }

  signedUrl(): Promise<string | null> {
    return Promise.resolve(null);
  }
}
