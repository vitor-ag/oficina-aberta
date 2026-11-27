import { promisify } from 'node:util';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, isValidPassword, verifyPassword } from '../auth/password.js';
import { sessionCookieName, sessionCookieOptions } from '../auth/session.js';
import { pool } from '../db/pool.js';

export const authRouter = express.Router();

const jsonBody = express.json({ limit: '8kb' });
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const limitAuthAttempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
});

authRouter.use((_request, response, next) => {
  response.set('Cache-Control', 'no-store');
  next();
});

function requireJson(request, response, next) {
  if (!request.is('application/json')) {
    return response.status(415).json({ error: 'Envie os dados como JSON.' });
  }

  return next();
}

function readEmail(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

  return email.length <= 254 && emailPattern.test(email) ? email : null;
}

async function startSession(request, user) {
  // Troca o identificador da sessão ao autenticar para impedir a fixação de sessão.
  await promisify(request.session.regenerate.bind(request.session))();
  request.session.user = user;
  await promisify(request.session.save.bind(request.session))();
}

authRouter.post('/register', limitAuthAttempts, requireJson, jsonBody, async (request, response) => {
  const email = readEmail(request.body);
  const password = request.body?.password;

  if (!email || !isValidPassword(password)) {
    return response.status(400).json({ error: 'Informe um e-mail válido e uma senha de 15 a 128 caracteres.' });
  }

  const passwordHash = await hashPassword(password);
  const { rows: [user] } = await pool.query(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id, email',
    [email, passwordHash],
  );

  if (!user) {
    return response.status(409).json({ error: 'Já existe uma conta com esse e-mail.' });
  }

  await startSession(request, user);
  return response.status(201).json({ user });
});

authRouter.post('/login', limitAuthAttempts, requireJson, jsonBody, async (request, response) => {
  const email = readEmail(request.body);
  const password = request.body?.password;

  if (!email || !isValidPassword(password)) {
    return response.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  const { rows: [account] } = await pool.query(
    'SELECT id, email, password_hash FROM users WHERE email = $1',
    [email],
  );

  if (!(await verifyPassword(password, account?.password_hash))) {
    return response.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  const user = { id: account.id, email: account.email };
  await startSession(request, user);
  return response.json({ user });
});

authRouter.get('/me', (request, response) => {
  response.json({ user: request.session.user ?? null });
});

authRouter.post('/logout', requireJson, async (request, response) => {
  await promisify(request.session.destroy.bind(request.session))();
  return response.clearCookie(sessionCookieName, sessionCookieOptions).json({ user: null });
});
