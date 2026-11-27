import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';
import { pool } from '../db/pool.js';

const secret = process.env.SESSION_SECRET?.trim();

if (!secret || secret.length < 32) {
  throw new Error('Configure SESSION_SECRET com pelo menos 32 caracteres aleatórios.');
}

export const sessionCookieName = 'oficina.sid';
export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

const PostgresSessionStore = connectPgSimple(session);

export const sessionMiddleware = session({
  name: sessionCookieName,
  secret,
  resave: false,
  saveUninitialized: false,
  store: new PostgresSessionStore({ pool, tableName: 'sessions' }),
  cookie: { ...sessionCookieOptions, maxAge: 8 * 60 * 60 * 1000 },
});

export function requireAuth(request, response, next) {
  response.set('Cache-Control', 'no-store');

  if (!request.session.user) {
    return response.status(401).json({ error: 'Entre na sua conta para continuar.' });
  }

  return next();
}
