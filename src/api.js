async function request(path, options) {
  const response = await fetch('/api/loans' + path, options);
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
