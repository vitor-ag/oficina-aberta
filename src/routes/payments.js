import { randomUUID } from 'node:crypto';
import express from 'express';
import { pool } from '../db/pool.js';
import { createPixPayment } from '../gateways/juntos-se-faz.js';

export const paymentsRouter = express.Router();

paymentsRouter.post('/', express.json({ limit: '8kb' }), async (request, response) => {
  const workshopId = request.body?.workshopId;

  if (!Number.isInteger(workshopId) || workshopId < 1 || workshopId > 2147483647) {
    return response.status(400).json({ error: 'Informe um ID de oficina válido.' });
  }

  try {
    const { rows: [workshop] } = await pool.query(
      'SELECT id, price_cents FROM workshops WHERE id = $1',
      [workshopId],
    );

    if (!workshop) {
      return response.status(404).json({ error: 'Oficina não encontrada.' });
    }

    const paymentId = randomUUID();
    let gatewayPayment;

    try {
      gatewayPayment = await createPixPayment({
        amountCents: workshop.price_cents,
        reference: paymentId,
      });
    } catch (error) {
      console.error('Falha ao criar Pix no gateway:', error.message);
      return response.status(502).json({ error: 'Não foi possível iniciar o Pix simulado.' });
    }

    const { rows: [payment] } = await pool.query(
      `INSERT INTO payments (
        id, workshop_id, amount_cents, gateway_payment_id, pix_code, status
      ) VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, workshop_id, amount_cents, pix_code, status, created_at`,
      [
        paymentId,
        workshop.id,
        workshop.price_cents,
        gatewayPayment.gatewayPaymentId,
        gatewayPayment.pixCode,
        gatewayPayment.status,
      ],
    );

    return response.status(201).json({ payment });
  } catch (error) {
    console.error('Falha ao registrar pagamento:', error.message);
    return response.status(500).json({ error: 'Não foi possível registrar o pagamento.' });
  }
});

const paymentIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

paymentsRouter.param('paymentId', (_request, response, next, paymentId) => {
  if (!paymentIdPattern.test(paymentId)) {
    return response.status(400).json({ error: 'Informe um ID de pagamento válido.' });
  }

  return next();
});

paymentsRouter.get('/:paymentId', async (request, response) => {
  response.set('Cache-Control', 'no-store');

  try {
    const { rows: [payment] } = await pool.query(
      `SELECT id, workshop_id, amount_cents, pix_code, status, created_at
       FROM payments
       WHERE id = $1`,
      [request.params.paymentId],
    );

    if (!payment) {
      return response.status(404).json({ error: 'Pagamento não encontrado.' });
    }

    return response.json({ payment });
  } catch (error) {
    console.error('Falha ao consultar pagamento:', error.message);
    return response.status(500).json({ error: 'Não foi possível consultar o pagamento.' });
  }
});

paymentsRouter.use((error, _request, response, next) => {
  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ error: 'Envie um JSON válido.' });
  }

  if (error.type === 'entity.too.large') {
    return response.status(413).json({ error: 'O corpo da requisição é muito grande.' });
  }

  return next(error);
});