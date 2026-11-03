import '../../config/load-env';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppModule } from '../../../app.module';
import { MockSeeder } from './mock-seeder';

/**
 * Loads the demo data into a real database (e.g. a staging Postgres):
 *   DATA_SOURCE=postgres yarn workspace api seed
 * Refuses to run against a database that already has users.
 */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  const ds = app.get(DataSource);
  const [{ count }] = await ds.query<{ count: string }[]>('SELECT COUNT(*) as count FROM users');
  if (Number(count) > 0) {
    Logger.warn('database is not empty — refusing to seed', 'Seed');
  } else {
    await app.get(MockSeeder).run();
  }
  await app.close();
}
void main();
