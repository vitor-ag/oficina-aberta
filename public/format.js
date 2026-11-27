const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const date = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export const paymentStatusLabels = {
  pending: 'Aguardando simulação',
  approved: 'Pagamento aprovado',
  declined: 'Pagamento recusado',
};

export function formatMoney(cents) {
  return money.format(cents / 100);
}

export function formatDate(value) {
  return date.format(new Date(value));
}
