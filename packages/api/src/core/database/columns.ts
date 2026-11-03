import { ColumnOptions, ValueTransformer } from 'typeorm';

/**
 * Column helpers that work on both Postgres (production) and sql.js (the
 * in-memory database of mock mode). Entities never use driver-specific types
 * directly.
 */
const isPostgres = (process.env.DATA_SOURCE || 'mock') === 'postgres';

const bigintToNumber: ValueTransformer = {
  to: (v: number | null | undefined) => v,
  from: (v: string | number | null) => (v === null || v === undefined ? v : Number(v)),
};

/** Integer money amount (IRR). */
export const moneyColumn = (options: ColumnOptions = {}): ColumnOptions => ({
  type: 'bigint',
  transformer: bigintToNumber,
  default: 0,
  ...options,
});

export const timestampColumn = (options: ColumnOptions = {}): ColumnOptions => ({
  type: isPostgres ? 'timestamptz' : 'datetime',
  ...options,
});

export const jsonColumn = (options: ColumnOptions = {}): ColumnOptions => ({
  type: isPostgres ? 'jsonb' : 'simple-json',
  ...options,
});

/** Enums are stored as plain strings so values can evolve without DB enum migrations. */
export const enumColumn = <T extends Record<string, string>>(
  _enumObject: T,
  defaultValue?: T[keyof T],
  options: ColumnOptions = {},
): ColumnOptions => ({
  type: 'varchar',
  length: 40,
  ...(defaultValue !== undefined ? { default: defaultValue } : {}),
  ...options,
});

export const floatColumn = (options: ColumnOptions = {}): ColumnOptions => ({
  type: isPostgres ? 'double precision' : 'real',
  default: 0,
  ...options,
});

export const textColumn = (options: ColumnOptions = {}): ColumnOptions => ({
  type: 'text',
  ...options,
});
