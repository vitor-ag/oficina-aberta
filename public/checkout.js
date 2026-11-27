import { postJson, requestJson } from './api.js';
import { initializeAuth } from './auth.js';
import { formatDate, formatMoney, paymentStatusLabels } from './format.js';
import { initializeHistory } from './history.js';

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

let currentPayment = null;
let currentUser = null;
let checkoutBusy = false;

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

  const amount = formatMoney(payment.amount_cents);
  paymentStatus.textContent = `${amount} · ${paymentStatusLabels[payment.status]}`;
  paymentStatus.dataset.state = payment.status;
  pixCode.value = payment.pix_code;
}

const paymentHistory = initializeHistory({
  onOpen: openHistoryPayment,
  onSessionExpired() {
    showUser(null);
    showFeedback('Sua sessão expirou. Entre novamente para continuar.', true);
  },
});

const showUser = initializeAuth((user) => {
  if (currentUser?.id !== user?.id) {
    renderPayment(null);
    showFeedback('');
  }

  currentUser = user;
  signInHint.hidden = Boolean(user);
  updateCheckoutControls();
  paymentHistory.setUser(user?.id ?? null);
});

function handleCheckoutError(error, userId) {
  if (currentUser?.id !== userId) return;

  if (error.status === 401) {
    showUser(null);
  }

  showFeedback(error.message, true);
}

function updateWorkshopDetails() {
  const workshop = workshopsById.get(workshopSelect.value);
  workshopDetails.textContent = workshop
    ? `${formatDate(workshop.starts_at)}. ${workshop.description}`
    : '';
}

async function openHistoryPayment(paymentId) {
  if (!currentUser || checkoutBusy) return;
  const userId = currentUser.id;

  setCheckoutBusy(true);
  showFeedback('Consultando pagamento…');

  try {
    const { payment } = await requestJson(`/api/payments/${paymentId}`);
    if (currentUser?.id !== userId) return;

    workshopSelect.value = String(payment.workshop_id);
    updateWorkshopDetails();
    renderPayment(payment);
    paymentStatus.focus();
    showFeedback('');
  } catch (error) {
    handleCheckoutError(error, userId);
  } finally {
    setCheckoutBusy(false);
  }
}

workshopSelect.addEventListener('change', () => {
  updateWorkshopDetails();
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
    paymentHistory.refresh();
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
      showFeedback(paymentStatusLabels[payment.status]);
      paymentHistory.refresh();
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
    const price = formatMoney(workshop.price_cents);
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
