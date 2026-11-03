import { Global, Module } from '@nestjs/common';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { existsSync, readFileSync } from 'fs';
import { appConfig } from 'src/core/config/app-config';

/**
 * Postgres in production; in-memory sql.js in mock mode (no database server
 * needed — the seeder fills it with sample data on boot).
 */
export function typeOrmOptions(): TypeOrmModuleOptions {
  const cfg = appConfig();
  if (cfg.dataSource === 'postgres') {
    return {
      type: 'postgres',
      host: cfg.db.host,
      port: cfg.db.port,
      username: cfg.db.user,
      password: cfg.db.password,
      database: cfg.db.name,
      autoLoadEntities: true,
      synchronize: cfg.db.synchronize,
      logging: cfg.db.logging,
    };
  }
  const location = cfg.db.sqljsLocation || undefined;
  return {
    type: 'sqljs',
    autoLoadEntities: true,
    synchronize: true,
    logging: cfg.db.logging,
    ...(location
      ? {
          location,
          autoSave: true,
          database: existsSync(location) ? new Uint8Array(readFileSync(location)) : undefined,
        }
      : {}),
  };
}

@Global()
@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: typeOrmOptions })],
  exports: [TypeOrmModule],
})
export class TypeOrmConfigModule {}
