const paymentsUrl = 'https://www.juntosefaz.com.br/gateway/api/v1/payments';

export async function createPixPayment({ amountCents, reference }) {
  const token = process.env.JUNTOS_SE_FAZ_TOKEN?.trim();

  if (!token) {
    throw new Error('Configure JUNTOS_SE_FAZ_TOKEN no ambiente.');
  }

  const response = await fetch(paymentsUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountCents / 100,
      currency: 'BRL',
      method: 'pix',
      reference,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Falha ao criar Pix no sandbox (HTTP ${response.status}).`);
  }

  const payment = await response.json();

  if (
    payment?.environment !== 'staging' ||
    payment.simulated !== true ||
    payment.status !== 'pending' ||
    typeof payment.id !== 'string' ||
    !payment.id ||
    typeof payment.pix_code !== 'string' ||
    !payment.pix_code
  ) {
    throw new Error('Resposta inesperada do gateway ao criar Pix.');
  }

  return {
    gatewayPaymentId: payment.id,
    status: payment.status,
    pixCode: payment.pix_code,
  };
}