import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const keyLength = 64;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummySalt = randomBytes(16);
const dummyKey = Buffer.alloc(keyLength);

export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 15 && password.length <= 128;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, keyLength, scryptOptions);

  return [salt.toString('hex'), key.toString('hex')].join(':');
}

export async function verifyPassword(password, passwordHash) {
  const [saltHex, keyHex] = passwordHash?.split(':') ?? [];
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : dummySalt;
  const expectedKey = keyHex ? Buffer.from(keyHex, 'hex') : dummyKey;
  const key = await deriveKey(password, salt, keyLength, scryptOptions);

  return expectedKey.length === key.length && timingSafeEqual(key, expectedKey) && Boolean(passwordHash);
}
