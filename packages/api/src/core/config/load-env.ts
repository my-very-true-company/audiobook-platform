import { config } from 'dotenv';
import { resolve } from 'path';

/**
 * Loads `.env.<NODE_ENV>` before any module is imported, because some column
 * types depend on the database driver (see core/database/columns.ts).
 * Real environment variables always win over the file.
 */
const env = process.env.NODE_ENV || 'development';
config({ path: resolve(process.cwd(), `.env.${env}`), quiet: true });
