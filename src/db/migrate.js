import { runner } from 'node-pg-migrate';
import { databaseConfig } from './pool.js';

await runner({
  databaseUrl: databaseConfig,
  dir: 'migrations',
  migrationsTable: 'pgmigrations',
  direction: 'up',
  checkOrder: true,
  singleTransaction: true,
});