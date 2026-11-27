import { postJson, requestJson } from './api.js';
import { initializeAuth } from './auth.js';

const form = document.querySelector('#checkout-form');
const workshopSelect = document.querySelector('#workshop');
const workshopDetails = document.querySelector('#workshop-details');
const signInHint = document.querySelector('#checkout-sign-in');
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
let currentUser = null;
let checkoutBusy = false;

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

function updateCheckoutControls() {
  workshopSelect.disabled = checkoutBusy || workshopsById.size === 0;
  submitButton.disabled = checkoutBusy || !currentUser || !workshopsById.has(workshopSelect.value);

  for (const button of simulationButtons) {
    button.disabled = checkoutBusy || !currentUser;
  }
}

function setCheckoutBusy(busy) {
  checkoutBusy = busy;
  updateCheckoutControls();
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

const showUser = initializeAuth((user) => {
  if (currentUser?.id !== user?.id) {
    renderPayment(null);
    showFeedback('');
  }

  currentUser = user;
  signInHint.hidden = Boolean(user);
  updateCheckoutControls();
});

function handleCheckoutError(error, userId) {
  if (currentUser?.id !== userId) return;

  if (error.status === 401) {
    showUser(null);
  }

  showFeedback(error.message, true);
}

workshopSelect.addEventListener('change', () => {
  const workshop = workshopsById.get(workshopSelect.value);
  workshopDetails.textContent = workshop
    ? `${date.format(new Date(workshop.starts_at))}. ${workshop.description}`
    : '';

  renderPayment(null);
  showFeedback('');
  updateCheckoutControls();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const workshop = workshopsById.get(workshopSelect.value);
  if (!workshop || !currentUser || checkoutBusy) return;
  const userId = currentUser.id;

  setCheckoutBusy(true);
  renderPayment(null);
  showFeedback('Gerando Pix simulado…');

  try {
    const { payment } = await postJson('/api/payments', { workshopId: workshop.id });
    if (currentUser?.id !== userId) return;

    renderPayment(payment);
    showFeedback('Pix de teste gerado.');
  } catch (error) {
    handleCheckoutError(error, userId);
  } finally {
    setCheckoutBusy(false);
  }
});

for (const button of simulationButtons) {
  button.addEventListener('click', async () => {
    if (currentPayment?.status !== 'pending' || !currentUser || checkoutBusy) return;

    const { id } = currentPayment;
    const status = button.dataset.status;
    const userId = currentUser.id;

    setCheckoutBusy(true);
    showFeedback('Simulando pagamento…');

    try {
      const { payment } = await postJson(`/api/payments/${id}/simulate`, { status });
      if (currentUser?.id !== userId) return;

      renderPayment(payment);
      paymentStatus.focus();
      showFeedback(statusLabels[payment.status]);
    } catch (error) {
      handleCheckoutError(error, userId);
    } finally {
      setCheckoutBusy(false);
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

  updateCheckoutControls();

  if (workshops.length === 0) {
    showFeedback('Nenhuma oficina está disponível agora.');
  }
} catch {
  workshopSelect.replaceChildren(new Option('Catálogo indisponível', ''));
  showFeedback('Não foi possível carregar as oficinas. Recarregue a página para tentar novamente.', true);
}
