import { randomUUID } from 'node:crypto';
import express from 'express';
import { requireAuth } from '../auth/session.js';
import { pool } from '../db/pool.js';
import { createPixPayment, simulatePixPayment } from '../gateways/juntos-se-faz.js';

export const paymentsRouter = express.Router();

paymentsRouter.use(requireAuth);

paymentsRouter.post('/', express.json({ limit: '8kb' }), async (request, response) => {
  const workshopId = request.body?.workshopId;

  if (!Number.isInteger(workshopId) || workshopId < 1 || workshopId > 2147483647) {
    return response.status(400).json({ error: 'Informe um ID de oficina válido.' });
  }

  try {
    // O valor da cobrança vem do catálogo do servidor, mesmo que o cliente envie um preço.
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
        id, workshop_id, amount_cents, gateway_payment_id, pix_code, status, user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, workshop_id, amount_cents, pix_code, status, created_at`,
      [
        paymentId,
        workshop.id,
        workshop.price_cents,
        gatewayPayment.gatewayPaymentId,
        gatewayPayment.pixCode,
        gatewayPayment.status,
        request.session.user.id,
      ],
    );

    return response.status(201).json({ payment });
  } catch (error) {
    console.error('Falha ao registrar pagamento:', error.message);
    return response.status(500).json({ error: 'Não foi possível registrar o pagamento.' });
  }
});

const paymentIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const historyPageSize = 10;

paymentsRouter.get('/', async (request, response) => {
  const { before } = request.query;

  if (before !== undefined && (typeof before !== 'string' || !paymentIdPattern.test(before))) {
    return response.status(400).json({ error: 'O cursor do histórico é inválido.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT p.id, p.amount_cents, p.status, p.created_at, w.name AS workshop_name
       FROM payments AS p
       JOIN workshops AS w ON w.id = p.workshop_id
       WHERE p.user_id = $1
         AND ($2::uuid IS NULL OR (p.created_at, p.id) < (
           SELECT created_at, id
           FROM payments
           WHERE id = $2 AND user_id = $1
         ))
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $3`,
      [request.session.user.id, before ?? null, historyPageSize + 1],
    );

    const payments = rows.slice(0, historyPageSize);
    const nextCursor = rows.length > historyPageSize ? payments.at(-1).id : null;

    return response.json({ payments, nextCursor });
  } catch (error) {
    console.error('Falha ao listar pagamentos:', error.message);
    return response.status(500).json({ error: 'Não foi possível carregar o histórico.' });
  }
});

paymentsRouter.param('paymentId', (_request, response, next, paymentId) => {
  if (!paymentIdPattern.test(paymentId)) {
    return response.status(400).json({ error: 'Informe um ID de pagamento válido.' });
  }

  return next();
});

paymentsRouter.get('/:paymentId', async (request, response) => {
  try {
    // O staging responde com exemplos de consulta. O último status confirmado fica no banco.
    const { rows: [payment] } = await pool.query(
      `SELECT id, workshop_id, amount_cents, pix_code, status, created_at
       FROM payments
       WHERE id = $1 AND user_id = $2`,
      [request.params.paymentId, request.session.user.id],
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

paymentsRouter.post(
  '/:paymentId/simulate',
  express.json({ limit: '8kb' }),
  async (request, response) => {
    const { paymentId } = request.params;
    const status = request.body?.status;
    const userId = request.session.user.id;

    if (status !== 'approved' && status !== 'declined') {
      return response.status(400).json({ error: 'Informe approved ou declined.' });
    }

    try {
      const { rows: [currentPayment] } = await pool.query(
        'SELECT gateway_payment_id, status FROM payments WHERE id = $1 AND user_id = $2',
        [paymentId, userId],
      );

      if (!currentPayment) {
        return response.status(404).json({ error: 'Pagamento não encontrado.' });
      }

      if (currentPayment.status !== 'pending') {
        return response.status(409).json({ error: 'O pagamento já foi finalizado.' });
      }

      let confirmedStatus;

      try {
        confirmedStatus = await simulatePixPayment({
          gatewayPaymentId: currentPayment.gateway_payment_id,
          status,
        });
      } catch (error) {
        console.error('Falha ao simular Pix no gateway:', error.message);
        return response.status(502).json({ error: 'Não foi possível simular o pagamento.' });
      }

      // A condição no UPDATE protege o status final contra simulações simultâneas.
      const { rows: [payment] } = await pool.query(
        `UPDATE payments
         SET status = $2
         WHERE id = $1 AND user_id = $3 AND status = 'pending'
         RETURNING id, workshop_id, amount_cents, pix_code, status, created_at`,
        [paymentId, confirmedStatus, userId],
      );

      if (!payment) {
        return response.status(409).json({ error: 'O pagamento já foi finalizado.' });
      }

      return response.json({ payment });
    } catch (error) {
      console.error('Falha ao atualizar pagamento:', error.message);
      return response.status(500).json({ error: 'Não foi possível atualizar o pagamento.' });
    }
  },
);
