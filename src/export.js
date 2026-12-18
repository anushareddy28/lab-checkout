import { returnConditions } from '../server/loans.js';

const columns = [
  ['Equipment', 'asset'], ['Asset tag', 'tag'], ['Borrower', 'borrower'],
  ['Checked out (UTC)', 'createdAt'], ['Due date', 'due'], ['Status', 'status'], ['Returned on (UTC)', 'returnedAt'], ['Checkout notes', 'note'], ['Return condition', 'returnCondition'], ['Return notes', 'returnNote'],
];

function csvCell(value) {
  let text = String(value ?? '');
  // Prevent spreadsheet applications from interpreting user-entered text as a formula.
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

const statusLabels = { out: 'On loan', overdue: 'Overdue', returned: 'Returned' };

export function checkoutCsv(loans) {
  const header = columns.map(([label]) => csvCell(label)).join(',');
  const rows = loans.map(loan => columns.map(([, key]) => csvCell(key === 'status' ? statusLabels[loan.status] ?? loan.status : key === 'returnCondition' ? returnConditions[loan.returnCondition] ?? '' : loan[key])).join(','));
  return [header, ...rows].join('\r\n') + '\r\n';
}

export function downloadCheckouts(loans, day) {
  const blob = new Blob([checkoutCsv(loans)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lab-checkouts-${day}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
