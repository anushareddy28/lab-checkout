async function request(path, options) {
  let response;
  try {
    response = await fetch('/api/loans' + path, { ...options, signal: AbortSignal.timeout(10000) });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('The service timed out. Refresh the register before retrying.');
    throw new Error('Could not reach the checkout service. Check your connection and try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error(typeof data?.message === 'string' ? data.message : 'The checkout service returned an unexpected response. Try again.');
    error.fields = data?.fields || {};
    throw error;
  }
  return data;
}

export async function getLoans() {
  const data = await request('');
  if (typeof data.day !== 'string' || !Array.isArray(data.loans)) {
    throw new Error('The checkout register returned incomplete data. Refresh and try again.');
  }
  return data;
}
export const createLoan = loan => request('', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(loan),
});
export const returnLoan = (id, details = {}) => request(`/${encodeURIComponent(id)}/return`, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(details),
});

export const changeDueDate = (id, due, previousDue) => request(`/${encodeURIComponent(id)}/due`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ due, previousDue }),
});
