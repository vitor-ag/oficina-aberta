const form = document.querySelector('#checkout-form');
const workshopSelect = document.querySelector('#workshop');
const workshopDetails = document.querySelector('#workshop-details');
const submitButton = document.querySelector('#submit-payment');
const feedback = document.querySelector('#feedback');
const paymentDetails = document.querySelector('#payment-details');
const paymentStatus = document.querySelector('#payment-status');
const pixCode = document.querySelector('#pix-code');
const simulationActions = document.querySelector('#simulation-actions');
const simulationButtons = simulationActions.querySelectorAll('button');

const statusLabels = {
  pending: 'Aguardando simulação',
  approved: 'Pagamento aprovado',
  declined: 'Pagamento recusado',
};

let currentPayment = null;

const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const date = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const workshopsById = new Map();

function showFeedback(message, isError = false) {
  feedback.textContent = message;
  feedback.dataset.error = String(isError);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    throw new Error(data?.error ?? 'Falha na comunicação com a API.');
  }

  return data;
}

function renderPayment(payment) {
  currentPayment = payment;
  paymentDetails.hidden = !payment;
  simulationActions.hidden = payment?.status !== 'pending';

  if (!payment) return;

  const amount = money.format(payment.amount_cents / 100);
  paymentStatus.textContent = `${amount} · ${statusLabels[payment.status]}`;
  pixCode.value = payment.pix_code;
}

workshopSelect.addEventListener('change', () => {
  const workshop = workshopsById.get(workshopSelect.value);
  workshopDetails.textContent = workshop
    ? `${date.format(new Date(workshop.starts_at))}. ${workshop.description}`
    : '';

  submitButton.disabled = !workshop;
  renderPayment(null);
  showFeedback('');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const workshop = workshopsById.get(workshopSelect.value);
  if (!workshop) return;

  submitButton.disabled = true;
  workshopSelect.disabled = true;
  renderPayment(null);
  showFeedback('Gerando Pix simulado…');

  try {
    const { payment } = await requestJson('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workshopId: workshop.id }),
    });

    renderPayment(payment);
    showFeedback('Pix de teste gerado.');
  } catch (error) {
    showFeedback(error.message, true);
  } finally {
    workshopSelect.disabled = false;
    submitButton.disabled = false;
  }
});

for (const button of simulationButtons) {
  button.addEventListener('click', async () => {
    if (currentPayment?.status !== 'pending') return;

    const { id } = currentPayment;
    const status = button.dataset.status;

    workshopSelect.disabled = true;
    submitButton.disabled = true;
    for (const action of simulationButtons) action.disabled = true;
    showFeedback('Simulando pagamento…');

    try {
      const { payment } = await requestJson(`/api/payments/${id}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });

      renderPayment(payment);
      paymentStatus.focus();
      showFeedback(statusLabels[payment.status]);
    } catch (error) {
      showFeedback(error.message, true);
    } finally {
      workshopSelect.disabled = false;
      submitButton.disabled = false;
      for (const action of simulationButtons) action.disabled = false;
    }
  });
}

try {
  const { workshops } = await requestJson('/api/workshops');

  workshopSelect.replaceChildren(new Option('Selecione uma oficina', ''));

  for (const workshop of workshops) {
    const id = String(workshop.id);
    workshopsById.set(id, workshop);
    const price = money.format(workshop.price_cents / 100);
    workshopSelect.add(new Option(`${workshop.name} · ${price}`, id));
  }

  workshopSelect.disabled = workshops.length === 0;

  if (workshops.length === 0) {
    showFeedback('Nenhuma oficina está disponível agora.');
  }
} catch {
  workshopSelect.replaceChildren(new Option('Catálogo indisponível', ''));
  showFeedback('Não foi possível carregar as oficinas. Recarregue a página para tentar novamente.', true);
}
