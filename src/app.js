import express from 'express';
import { pool } from './db/pool.js';
import { paymentsRouter } from './routes/payments.js';
import { fileURLToPath } from 'node:url';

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

app.get('/api/workshops', async (_request, response) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, name, description, starts_at, price_cents
      FROM workshops
      ORDER BY starts_at, id
    `);

    response.json({ workshops: rows });
  } catch (error) {
    console.error('Falha ao listar oficinas:', error.message);
    response.status(500).json({ error: 'Não foi possível listar as oficinas.' });
  }
});

app.use('/api/payments', paymentsRouter);
const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
app.use(express.static(publicDirectory));