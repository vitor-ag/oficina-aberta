const paymentsUrl = 'https://www.juntosefaz.com.br/gateway/api/v1/payments';

async function postToSandbox(path, body) {
  const token = process.env.JUNTOS_SE_FAZ_TOKEN?.trim();

  if (!token) {
    throw new Error('Configure JUNTOS_SE_FAZ_TOKEN no ambiente.');
  }

  const response = await fetch(`${paymentsUrl}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Falha na requisição ao sandbox (HTTP ${response.status}).`);
  }

  const payment = await response.json();

  if (payment?.environment !== 'staging' || payment.simulated !== true) {
    throw new Error('Resposta inesperada do sandbox.');
  }

  return payment;
}

export async function createPixPayment({ amountCents, reference }) {
  const payment = await postToSandbox('', {
    amount: amountCents / 100,
    currency: 'BRL',
    method: 'pix',
    reference,
  });

  if (
    payment.status !== 'pending' ||
    typeof payment.id !== 'string' ||
    !payment.id ||
    typeof payment.pix_code !== 'string' ||
    !payment.pix_code
  ) {
    throw new Error('Resposta inesperada ao criar Pix.');
  }

  return {
    gatewayPaymentId: payment.id,
    status: payment.status,
    pixCode: payment.pix_code,
  };
}

export async function simulatePixPayment({ gatewayPaymentId, status }) {
  if (status !== 'approved' && status !== 'declined') {
    throw new Error('Status de simulação inválido.');
  }

  const action = status === 'approved' ? 'approve' : 'decline';
  const path = `/${encodeURIComponent(gatewayPaymentId)}/${action}`;
  const payment = await postToSandbox(path, {});

  if (payment.id !== gatewayPaymentId || payment.status !== status) {
    throw new Error('Resposta inesperada ao simular Pix.');
  }

  return payment.status;
}