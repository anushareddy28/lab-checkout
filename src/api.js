async function request(path, options) {
  let response;
  try {
    response = await fetch('/api/loans' + path, { ...options, signal: AbortSignal.timeout(10000) });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('The service timed out. Refresh the register before retrying.');
    throw new Error('Could not reach the checkout service. Check your connection and try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.message || 'Could not reach the checkout service. Try again.');
    error.fields = data?.fields || {};
    throw error;
  }
  return data;
}

export const getLoans = () => request('');
export const createLoan = loan => request('', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(loan),
});
export const returnLoan = id => request(`/${encodeURIComponent(id)}/return`, { method: 'PATCH' });

export const changeDueDate = (id, due, previousDue) => request(`/${encodeURIComponent(id)}/due`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ due, previousDue }),
});
