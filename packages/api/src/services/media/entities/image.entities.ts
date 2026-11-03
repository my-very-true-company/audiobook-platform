import { Column, Entity, Index } from 'typeorm';
import { ImageKind } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import { enumColumn } from 'src/core/database/columns';

/** Avatar / cover images stored in object storage. Served via `/media/images/:id`. */
@Entity('image_assets')
export class ImageAsset extends BaseEntity {
  @Column(enumColumn(ImageKind))
  kind: ImageKind;

  @Index()
  @Column({ type: 'uuid' })
  ownerId: string;

  @Column({ type: 'varchar', length: 300, select: false })
  storageKey: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  originalFilename: string | null;

  @Column({ type: 'varchar', length: 80, default: 'application/octet-stream' })
  contentType: string;

  @Column({
    type: 'bigint',
    default: 0,
    transformer: { to: (v: number) => v, from: (v: string | number) => Number(v) },
  })
  sizeBytes: number;
}
