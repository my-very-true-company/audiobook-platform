import { CreateDateColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { timestampColumn } from 'src/core/database/columns';

export abstract class BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn(timestampColumn() as object)
  createdAt: Date;

  @UpdateDateColumn(timestampColumn() as object)
  updatedAt: Date;
}

/** For append-only records (events, ledger, logs): no updatedAt on purpose. */
export abstract class ImmutableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn(timestampColumn() as object)
  createdAt: Date;
}
