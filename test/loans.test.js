import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDay, loanStatus, readLoan, InputError } from '../server/loans.js';

const now = new Date('2026-12-18T12:00:00Z');
const loan = { asset: ' Projector ', borrower: ' Demo Borrower ', tag: ' av-04 ', due: '2026-12-18' };

test('normalizes loan fields and keeps the due day valid through the UTC day', () => {
  assert.deepEqual(readLoan(loan, now), {
    asset: 'Projector', borrower: 'Demo Borrower', tag: 'AV-04', due: '2026-12-18', note: '',
  });
});

test('validates calendar dates and rejects malformed fields', () => {
  assert.equal(isDay('2028-02-29'), true);
  assert.equal(isDay('2027-02-29'), false);
  assert.throws(() => readLoan({ ...loan, due: '2026-12-17', tag: 'AV/04', borrower: {} }, now),
    error => error instanceof InputError && Boolean(error.fields.due && error.fields.tag && error.fields.borrower));
});

test('keeps returned loans out of overdue status', () => {
  const due = '2026-12-17';
  assert.equal(loanStatus({ due }, '2026-12-18'), 'overdue');
  assert.equal(loanStatus({ due, returnedAt: now }, '2026-12-18'), 'returned');
});

test('rejects the same due date once the UTC day rolls over', () => {
  assert.equal(readLoan(loan, new Date('2026-12-18T23:59:59Z')).due, '2026-12-18');
  assert.throws(() => readLoan(loan, new Date('2026-12-19T00:00:00Z')), error => {
    assert.ok(error instanceof InputError);
    assert.deepEqual(Object.keys(error.fields), ['due']);
    return true;
  });
});

test('rejects non-ASCII tags before normalization can expand or disguise them', () => {
  for (const tag of ['ß', 'é', 'K-1', 'ß'.repeat(24)]) {
    assert.throws(() => readLoan({ ...loan, tag }, now),
      error => error instanceof InputError && Boolean(error.fields.tag));
  }
  assert.equal(readLoan({ ...loan, tag: 'cam_12-z' }, now).tag, 'CAM_12-Z');
});


test('rejects non-object payloads and reports the actual field constraint', () => {
  for (const payload of [null, [], 'checkout']) {
    assert.throws(() => readLoan(payload, now), /Send a JSON object/);
  }
  assert.equal(isDay(['2026-12-18']), false);
  assert.throws(() => readLoan({ ...loan, asset: 'a'.repeat(81), note: 5 }, now), error => {
    assert.equal(error.fields.asset, 'Equipment name must be up to 80 characters.');
    assert.equal(error.fields.note, 'Notes must be text.');
    return true;
  });
});


test('allows international names and multiline notes while rejecting embedded control characters', () => {
  const valid = readLoan({ ...loan, borrower: 'B. Anusha', asset: 'మైక్రోస్కోప్', note: 'Cable\nAdapter' }, now);
  assert.equal(valid.asset, 'మైక్రోస్కోప్');
  assert.equal(valid.note, 'Cable\nAdapter');
  assert.throws(() => readLoan({ ...loan, borrower: 'Demo\nBorrower', note: 'Cable\u0000Adapter' }, now),
    error => Boolean(error.fields.borrower && error.fields.note));
});
