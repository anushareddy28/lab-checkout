export class InputError extends Error {
  constructor(message, fields = {}) {
    super(message);
    this.fields = fields;
  }
}

export function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+parsed) && today(parsed) === value;
}

export function readLoan(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new InputError('Send a JSON object describing the checkout.');
  }
  const fields = {};
  const values = {};
  for (const [key, label, max, required] of [
    ['asset', 'Equipment name', 80, true],
    ['tag', 'Asset tag', 24, true],
    ['borrower', 'Borrower name', 80, true],
    ['note', 'Notes', 500, false],
    ['due', 'Due date', 10, true],
  ]) {
    const raw = body?.[key] ?? '';
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (typeof raw !== 'string') fields[key] = `${label} must be text.`;
    else if (required && !value) fields[key] = `${label} is required.`;
    else if (value.length > max) fields[key] = `${label} must be up to ${max} characters.`;
    else if (key !== 'note' && /[\u0000-\u001f\u007f]/.test(value)) fields[key] = `${label} must be on one line.`;
    else if (key === 'note' && /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fields[key] = 'Notes contain unsupported control characters.';
    values[key] = value;
  }

  if (values.tag && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(values.tag)) {
    fields.tag = 'Use ASCII letters, numbers, dashes or underscores.';
  }
  values.tag = values.tag.toUpperCase();
  if (!isDay(values.due) || values.due < today(now)) {
    fields.due = 'Choose today or a future date.';
  }
  if (Object.keys(fields).length) throw new InputError('Check the highlighted fields.', fields);
  return values;
}

export function loanStatus(loan, day) {
  if (loan.returnedAt) return 'returned';
  return loan.due < day ? 'overdue' : 'out';
}


export function readDueChange(body, now) {
  const fields = {};
  if (!isDay(body?.due) || body.due < today(now)) fields.due = 'Choose today or a future date.';
  if (!isDay(body?.previousDue)) fields.previousDue = 'Refresh the checkout before changing its due date.';
  if (Object.keys(fields).length) throw new InputError('Check the due date.', fields);
  return { due: body.due, previousDue: body.previousDue };
}

export const returnConditions = {
  good: 'Good condition',
  damaged: 'Damaged',
  'missing-accessories': 'Missing accessories',
  'needs-inspection': 'Needs inspection',
};

export function readReturn(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InputError('Send a JSON return record.');
  const { returnCondition = null, returnNote = '' } = body;
  const fields = {};
  if (returnCondition !== null && (typeof returnCondition !== 'string' || !Object.prototype.hasOwnProperty.call(returnConditions, returnCondition))) {
    fields.returnCondition = 'Choose a valid return condition.';
  }
  if (typeof returnNote !== 'string' || returnNote.trim().length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(returnNote)) {
    fields.returnNote = 'Enter a valid return note of up to 500 characters.';
  }
  if (Object.keys(fields).length) throw new InputError('Check the return details.', fields);
  return { returnCondition, returnNote: returnNote.trim() };
}
