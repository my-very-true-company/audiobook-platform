import { Global, Module } from '@nestjs/common';
import { appConfig } from 'src/core/config/app-config';
import { ObjectStorage } from './storage.port';
import { LocalDiskStorage } from './local-disk.storage';
import { MinioStorage } from './minio.storage';

@Global()
@Module({
  providers: [
    {
      provide: ObjectStorage,
      useClass: appConfig().storage.driver === 'minio' ? MinioStorage : LocalDiskStorage,
    },
  ],
  exports: [ObjectStorage],
})
export class StorageModule {}
