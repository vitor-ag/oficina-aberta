import { fileURLToPath } from 'node:url';
import express from 'express';
import { sessionMiddleware } from './auth/session.js';
import { pool } from './db/pool.js';
import { authRouter } from './routes/auth.js';
import { paymentsRouter } from './routes/payments.js';

export const app = express();

app.disable('x-powered-by');

if (process.env.TRUST_PROXY === '1') {
  app.set('trust proxy', 1);
}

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

app.use('/api/auth', sessionMiddleware, authRouter);
app.use('/api/payments', sessionMiddleware, paymentsRouter);

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
app.use(express.static(publicDirectory));

app.use((error, _request, response, next) => {
  if (response.headersSent) {
    return next(error);
  }

  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ error: 'Envie um JSON válido.' });
  }

  if (error.type === 'entity.too.large') {
    return response.status(413).json({ error: 'O corpo da requisição é muito grande.' });
  }

  console.error('Falha ao processar requisição:', error.message);
  return response.status(500).json({ error: 'Não foi possível concluir a operação.' });
});
