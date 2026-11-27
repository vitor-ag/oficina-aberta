import { requestJson } from './api.js';
import { formatDate, formatMoney, paymentStatusLabels } from './format.js';

export function initializeHistory({ onOpen, onSessionExpired }) {
  const section = document.querySelector('#payment-history');
  const list = document.querySelector('#history-list');
  const feedback = document.querySelector('#history-feedback');
  const moreButton = document.querySelector('#history-more');

  let userId = null;
  let nextCursor = null;
  let activeRequest = null;

  function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.dataset.error = String(isError);
  }

  function paymentItem(payment) {
    const item = document.createElement('li');
    const summary = document.createElement('div');
    const title = document.createElement('strong');
    const details = document.createElement('p');
    const button = document.createElement('button');

    item.className = 'history-item';
    title.textContent = payment.workshop_name;
    details.className = 'history-meta';
    details.textContent = [
      formatDate(payment.created_at),
      formatMoney(payment.amount_cents),
      paymentStatusLabels[payment.status],
    ].join(' · ');

    button.type = 'button';
    button.className = 'secondary-button';
    button.textContent = 'Ver pagamento';
    button.setAttribute('aria-label', 'Ver pagamento de ' + payment.workshop_name);
    button.addEventListener('click', () => onOpen(payment.id));

    summary.append(title, details);
    item.append(summary, button);
    return item;
  }

  async function load(before = null) {
    if (!userId) return;

    activeRequest?.abort();
    const controller = new AbortController();
    activeRequest = controller;

    const url = new URL('/api/payments', location.origin);
    if (before) url.searchParams.set('before', before);

    moreButton.disabled = true;
    showFeedback('Carregando pagamentos…');

    try {
      const { payments, nextCursor: cursor } = await requestJson(url, { signal: controller.signal });
      if (controller.signal.aborted) return;

      const items = payments.map(paymentItem);
      if (before) {
        list.append(...items);
      } else {
        list.replaceChildren(...items);
      }

      nextCursor = cursor;
      moreButton.hidden = !nextCursor;
      showFeedback(list.childElementCount ? '' : 'Você ainda não tem pagamentos.');
    } catch (error) {
      if (controller.signal.aborted) return;

      if (error.status === 401) {
        onSessionExpired();
        return;
      }

      showFeedback(error.message, true);
    } finally {
      if (activeRequest === controller) {
        activeRequest = null;
        moreButton.disabled = false;
      }
    }
  }

  moreButton.addEventListener('click', () => load(nextCursor));

  return {
    setUser(nextUserId) {
      if (userId === nextUserId) return;

      // Uma resposta em trânsito da conta anterior nunca deve preencher a lista da próxima.
      activeRequest?.abort();
      userId = nextUserId;
      nextCursor = null;
      section.hidden = !userId;
      moreButton.hidden = true;
      list.replaceChildren();
      showFeedback('');

      if (userId) load();
    },
    refresh() {
      return load();
    },
  };
}
