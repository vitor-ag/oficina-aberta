import { Pool } from 'pg';

export const databaseConfig = {
  host: process.env.POSTGRES_HOST ?? '127.0.0.1',
  port: Number(process.env.POSTGRES_PORT ?? 5433),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  connectionTimeoutMillis: 3000,
};

export const pool = new Pool(databaseConfig);

pool.on('error', (error) => {
  console.error('Erro em uma conexão ociosa do PostgreSQL:', error.message);
});