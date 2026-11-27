import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { Client } from 'pg';

const httpFetch = globalThis.fetch;
const databaseName = 'oficina_test_' + randomBytes(8).toString('hex');
const password = 'oficina-teste-seguro-123';
const gatewayUrl = 'https://www.juntosefaz.com.br/gateway/api/v1/payments';

let admin;
let databaseCreated = false;
let pool;
let server;
let baseUrl;

before(async () => {
  const connection = {
    host: process.env.POSTGRES_HOST ?? '127.0.0.1',
    port: Number(process.env.POSTGRES_PORT ?? 5433),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    connectionTimeoutMillis: 3000,
  };

  admin = new Client({ ...connection, database: 'postgres' });
  await admin.connect();
  await admin.query('CREATE DATABASE ' + databaseName);
  databaseCreated = true;

  process.env.POSTGRES_DB = databaseName;
  process.env.SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.JUNTOS_SE_FAZ_TOKEN = 'token-de-teste';
  process.env.NODE_ENV = 'test';
  process.env.TRUST_PROXY = '0';

  ({ pool } = await import('../src/db/pool.js'));
  await import('../src/db/migrate.js');
  const { app } = await import('../src/app.js');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    if (pool) await pool.end();
    if (databaseCreated) await admin.query('DROP DATABASE ' + databaseName);
  } finally {
    if (admin) await admin.end();
  }
});

async function request(path, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;

  const response = await httpFetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

  const data = await response.json();
  const setCookie = response.headers.get('set-cookie');
  return { status: response.status, data, cookie: setCookie?.split(';')[0], setCookie };
}

function post(path, body, cookie) {
  return request(path, { method: 'POST', body, cookie });
}

async function register(email) {
  const result = await post('/api/auth/register', { email, password });
  assert.equal(result.status, 201);
  return { ...result.data.user, cookie: result.cookie, setCookie: result.setCookie };
}

test('carrega a API e o catálogo, e exige sessão para o histórico', async () => {
  assert.deepEqual((await request('/api/health')).data, { status: 'ok' });
  assert.deepEqual((await request('/api/ready')).data, { status: 'ready' });
  const catalog = await request('/api/workshops');
  assert.equal(catalog.status, 200);
  assert.equal(catalog.data.workshops.length, 3);
  assert.equal((await request('/api/payments')).status, 401);
});

test('cadastra, normaliza o e-mail, protege a senha e invalida a sessão ao sair', async () => {
  assert.equal((await post('/api/auth/register', { email: 'invalido', password: 'curta' })).status, 400);
  const account = await register('Conta-Teste@example.com');
  assert.equal(account.email, 'conta-teste@example.com');
  assert.ok(account.cookie.startsWith('oficina.sid='));
  assert.match(account.setCookie, /HttpOnly/i);
  assert.match(account.setCookie, /SameSite=Lax/i);

  const { rows: [stored] } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [account.id]);
  assert.notEqual(stored.password_hash, password);
  assert.match(stored.password_hash, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.equal((await post('/api/auth/register', { email: account.email, password })).status, 409);
  assert.equal((await post('/api/auth/login', { email: account.email, password: password + 'x' })).status, 401);

  const login = await post('/api/auth/login', { email: account.email, password }, account.cookie);
  assert.equal(login.status, 200);
  assert.deepEqual(login.data, { user: { id: account.id, email: account.email } });
  assert.notEqual(login.cookie, account.cookie);
  assert.deepEqual((await request('/api/auth/me', { cookie: account.cookie })).data, { user: null });
  assert.equal((await post('/api/auth/logout', {}, login.cookie)).status, 200);
  assert.deepEqual((await request('/api/auth/me', { cookie: login.cookie })).data, { user: null });
});

test('cria Pix pelo preço do catálogo, restringe acesso e salva o resultado do sandbox', async (context) => {
  const owner = await register('dono-pix@example.com');
  const other = await register('outra-conta@example.com');
  const { data: { workshops: [workshop] } } = await request('/api/workshops');
  const references = [];
  const sandbox = context.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer token-de-teste');

    if (url === gatewayUrl) {
      const body = JSON.parse(options.body);
      assert.equal(body.amount, workshop.price_cents / 100);
      assert.equal(body.currency, 'BRL');
      assert.equal(body.method, 'pix');
      references.push(body.reference);
      const id = 'payments_' + randomUUID();
      return Response.json({
        id, status: 'pending', pix_code: 'SIMULATED_PIX_NOT_PAYABLE_' + id,
        environment: 'staging', simulated: true,
      }, { status: 201 });
    }

    const [id, action] = url.slice(gatewayUrl.length + 1).split('/');
    assert.ok(action === 'approve' || action === 'decline');
    return Response.json({
      id, status: action === 'approve' ? 'approved' : 'declined', environment: 'staging', simulated: true,
    });
  });

  assert.equal((await post('/api/payments', { workshopId: 0 }, owner.cookie)).status, 400);
  assert.equal((await post('/api/payments', { workshopId: 2147483647 }, owner.cookie)).status, 404);
  assert.equal(sandbox.mock.callCount(), 0);

  for (const outcome of ['approved', 'declined']) {
    const creation = await post('/api/payments', { workshopId: workshop.id, amountCents: 1 }, owner.cookie);
    assert.equal(creation.status, 201);
    const { payment } = creation.data;
    assert.equal(payment.id, references.at(-1));
    assert.equal(payment.amount_cents, workshop.price_cents);
    assert.equal(payment.status, 'pending');
    assert.match(payment.pix_code, /^SIMULATED_PIX_NOT_PAYABLE_/);

    const path = '/api/payments/' + payment.id;
    assert.equal((await request(path, { cookie: other.cookie })).status, 404);
    assert.equal((await post(path + '/simulate', { status: outcome }, other.cookie)).status, 404);
    assert.equal((await post(path + '/simulate', { status: outcome }, owner.cookie)).status, 200);
    assert.equal((await request(path, { cookie: owner.cookie })).data.payment.status, outcome);
    assert.equal((await post(path + '/simulate', { status: outcome }, owner.cookie)).status, 409);
  }

  const ownerHistory = await request('/api/payments', { cookie: owner.cookie });
  assert.deepEqual(ownerHistory.data.payments.map((payment) => payment.status), ['declined', 'approved']);
  assert.deepEqual((await request('/api/payments', { cookie: other.cookie })).data.payments, []);
  assert.equal(sandbox.mock.callCount(), 4);
});

test('retorna erro do gateway sem criar um registro de pagamento', async (context) => {
  const owner = await register('gateway-indisponivel@example.com');
  const { data: { workshops: [workshop] } } = await request('/api/workshops');
  context.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }));

  const creation = await post('/api/payments', { workshopId: workshop.id }, owner.cookie);
  assert.equal(creation.status, 502);
  assert.deepEqual((await request('/api/payments', { cookie: owner.cookie })).data.payments, []);
});

test('continua o histórico sem duplicatas mesmo quando os pagamentos têm a mesma data', async () => {
  const owner = await register('conta-historico@example.com');
  const other = await register('outra-conta-historico@example.com');
  const { data: { workshops: [workshop] } } = await request('/api/workshops');

  await pool.query(
    `INSERT INTO payments (id, user_id, workshop_id, amount_cents, gateway_payment_id, pix_code, status, created_at)
     SELECT gen_random_uuid(), $1, $2, $3, 'demo_history_' || number, 'DEMO', 'pending', '2026-01-01T12:00:00Z'
     FROM generate_series(1, 11) AS number`,
    [owner.id, workshop.id, workshop.price_cents],
  );

  const first = await request('/api/payments', { cookie: owner.cookie });
  assert.equal(first.data.payments.length, 10);
  assert.equal(first.data.nextCursor, first.data.payments.at(-1).id);
  const nextPath = '/api/payments?before=' + first.data.nextCursor;
  const next = await request(nextPath, { cookie: owner.cookie });
  assert.equal(next.data.payments.length, 1);
  assert.equal(next.data.nextCursor, null);
  assert.equal(new Set([...first.data.payments, ...next.data.payments].map(({ id }) => id)).size, 11);
  assert.deepEqual((await request(nextPath, { cookie: other.cookie })).data.payments, []);
  assert.equal((await request('/api/payments?before=invalido', { cookie: owner.cookie })).status, 400);
});
