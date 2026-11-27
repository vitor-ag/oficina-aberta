import express from 'express';
import { pool } from './db/pool.js';

export const app = express();

app.disable('x-powered-by');

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/ready', async (_request, response) => {
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ready' });
  } catch (error) {
    console.error('Falha ao verificar o PostgreSQL:', error.message);
    response.status(503).json({ status: 'unavailable' });
  }
});