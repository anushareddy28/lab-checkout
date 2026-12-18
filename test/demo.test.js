import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemoService } from '../src/demo.js';

const clock = () => new Date('2026-12-19T12:00:00Z');

test('browser demo starts with sample records and persists the same checkout and condition workflow', async () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const service = createDemoService(storage, clock);
  assert.equal((await service.getLoans()).loans.length, 6);
  const payload = { asset: 'Projector', tag: 'TEST-01', borrower: 'Demo', due: '2026-12-19' };
  const record = await service.createLoan(payload);
  await assert.rejects(service.createLoan(payload), error => Boolean(error.fields.tag));
  await service.changeDueDate(record.id, '2026-12-21', payload.due);
  await service.returnLoan(record.id, { returnCondition: 'damaged', returnNote: 'Loose handle' });
  const reopened = createDemoService(storage, clock);
  const saved = (await reopened.getLoans()).loans.find(loan => loan.id === record.id);
  assert.equal(saved.due, '2026-12-21');
  assert.equal(saved.status, 'returned');
  assert.equal(saved.returnNote, 'Loose handle');
  assert.equal(saved.returnCondition, 'damaged');
});

test('demo retains the existing stored records and works if browser storage is unavailable', async () => {
  const existing = [{ id: 'old', asset: 'Camera', tag: 'CAM-1', borrower: 'Demo', due: '2026-12-20', returnedAt: null }];
  const saved = createDemoService({ getItem: () => JSON.stringify(existing) }, clock);
  assert.equal((await saved.getLoans()).loans[0].id, 'old');
  const privateMode = createDemoService(undefined, clock);
  assert.equal((await privateMode.getLoans()).loans.length, 6);
  await privateMode.createLoan({ asset: 'Camera', tag: 'TEST-02', borrower: 'Demo', due: '2026-12-20' });
  assert.equal((await privateMode.getLoans()).loans.length, 7);
});
