export async function requestJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    const error = new Error(data?.error ?? 'Falha na comunicação com a API.');
    error.status = response.status;
    throw error;
  }

  return data;
}

export function postJson(url, body) {
  return requestJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
