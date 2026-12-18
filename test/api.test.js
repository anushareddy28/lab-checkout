import { once } from 'node:events';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.js';

const day = new Date('2026-12-18T08:00:00Z');
const records = [];
let databaseReady = true;
const repository = {
  async ping() { if (!databaseReady) throw new Error('unavailable'); },
  async list() {
    if (!databaseReady) throw Object.assign(new Error('internal connection detail'), { name: 'MongoServerSelectionError' });
    return records;
  },
  async create(value, now) {
    if (records.some(row => row.tag === value.tag && !row.returnedAt)) {
      throw Object.assign(new Error('duplicate'), { code: 11000 });
    }
    const row = { ...value, createdAt: now, returnedAt: null, _id: (records.length + 1).toString(16).padStart(24, '0') };
    records.unshift(row);
    return row;
  },
  async changeDue(id, due, previousDue) {
    const row = records.find(record => record._id === id);
    if (row && !row.returnedAt && row.due === previousDue) row.due = due;
    return row;
  },
  async markReturned(id, now, details) {
    const row = records.find(record => record._id === id);
    if (row && !row.returnedAt) Object.assign(row, details, { returnedAt: now });
    return row;
  },
};
let server;
let base;

before(async () => {
  server = createApp(repository, () => day).listen(0, '127.0.0.1');
  if (!server.listening) await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api/loans`;
});
after(() => server && new Promise(resolve => server.close(resolve)));

const valid = { asset: 'Projector', tag: ' pro-1 ', borrower: 'Demo Borrower', due: '2026-12-18', note: 'HDMI cable' };
const submit = body => fetch(base, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('creates and lists a loan, blocks a duplicate, returns it safely, then allows reissue', async () => {
  const response = await submit(valid);
  assert.equal(response.status, 201);
  const loan = await response.json();
  assert.equal(loan.tag, 'PRO-1');
  assert.equal(loan.status, 'out');
  const listing = await (await fetch(base)).json();
  assert.equal(listing.day, '2026-12-18');
  assert.equal(listing.loans[0].id, loan.id);
  assert.equal((await submit(valid)).status, 409);

  const endpoint = `${base}/${loan.id}/return`;
  const firstReturn = await fetch(endpoint, { method: 'PATCH' });
  assert.equal(firstReturn.status, 200);
  const returned = await firstReturn.json();
  assert.equal(returned.status, 'returned');
  const retried = await (await fetch(endpoint, { method: 'PATCH' })).json();
  assert.equal(retried.returnedAt, returned.returnedAt);
  assert.equal((await submit(valid)).status, 201);
});

test('rejects blank names, past due dates and invalid calendar dates', async () => {
  const error = await submit({ ...valid, borrower: '   ', due: '2026-12-17' });
  assert.equal(error.status, 400);
  assert.deepEqual(Object.keys((await error.json()).fields).sort(), ['borrower', 'due']);
  assert.equal((await submit({ ...valid, due: '2027-02-29' })).status, 400);
});

test('returns readable errors for malformed JSON, an invalid ID and a missing loan', async () => {
  const malformed = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).message, 'The request is not valid JSON.');
  assert.equal((await fetch(base + '/invalid/return', { method: 'PATCH' })).status, 400);
  assert.equal((await fetch(base + '/ffffffffffffffffffffffff/return', { method: 'PATCH' })).status, 404);
});

test('shows an earlier due date as overdue', async () => {
  await repository.create({ ...valid, tag: 'PRO-2', due: '2026-12-17' }, day);
  const data = await (await fetch(base)).json();
  assert.equal(data.loans.find(loan => loan.tag === 'PRO-2').status, 'overdue');
});


test('rejects unsupported media types and prevents caching of API errors', async () => {
  const wrongType = await fetch(base, { method: 'POST', body: 'borrower=Demo' });
  assert.equal(wrongType.status, 415);
  assert.equal(wrongType.headers.get('cache-control'), 'no-store');
  const invalidJson = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(invalidJson.status, 400);
  assert.equal(invalidJson.headers.get('cache-control'), 'no-store');
  const oversized = await submit({ ...valid, note: 'x'.repeat(9000) });
  assert.equal(oversized.status, 413);
  assert.equal(oversized.headers.get('cache-control'), 'no-store');
});


test('allows due date changes only for active loans and rejects stale edits', async () => {
  const created = await (await submit({ ...valid, tag: 'DUE-01' })).json();
  const patch = (due, previousDue) => fetch(`${base}/${created.id}/due`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ due, previousDue }),
  });
  assert.equal((await patch('2026-12-17', valid.due)).status, 400);
  assert.equal((await patch('2026-12-20', valid.due)).status, 200);
  assert.equal((await patch('2026-12-20', valid.due)).status, 200);
  assert.equal((await patch('2026-12-21', valid.due)).status, 409);
  await fetch(`${base}/${created.id}/return`, { method: 'PATCH' });
  assert.equal((await patch('2026-12-21', '2026-12-20')).status, 409);
});


test('health endpoint distinguishes an available database from an unavailable one', async () => {
  const endpoint = base.replace(/loans$/, 'health');
  const ready = await fetch(endpoint);
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ready' });
  databaseReady = false;
  try {
    const unavailable = await fetch(endpoint);
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).status, 'unavailable');
  } finally {
    databaseReady = true;
  }
});


test('database connectivity errors are reported without exposing connection details', async () => {
  databaseReady = false;
  try {
    const response = await fetch(base);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.match(body.message, /temporarily unavailable/);
    assert.doesNotMatch(body.message, /internal connection detail/);
  } finally {
    databaseReady = true;
  }
});


test('register responses expose the documented checkout fields only', async () => {
  const row = await repository.create({ ...valid, tag: 'PRIVATE-01', internal: 'test-only metadata' }, day);
  const listed = (await (await fetch(base)).json()).loans.find(loan => loan.id === row._id);
  assert.deepEqual(Object.keys(listed).sort(), ['asset', 'borrower', 'createdAt', 'due', 'id', 'note', 'returnCondition', 'returnNote', 'returnedAt', 'status', 'tag']);
  assert.equal(listed.returnedAt, null);
});


test('records return condition and notes once, preserving them on a repeated return', async () => {
  const created = await (await submit({ ...valid, tag: 'COND-01' })).json();
  const patch = details => fetch(`${base}/${created.id}/return`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(details),
  });
  assert.equal((await patch({ returnCondition: 'unknown' })).status, 400);
  const returned = await (await patch({ returnCondition: 'damaged', returnNote: 'Bent leg' })).json();
  assert.equal(returned.returnCondition, 'damaged');
  assert.equal(returned.returnNote, 'Bent leg');
  const retry = await (await patch({ returnCondition: 'good' })).json();
  assert.equal(retry.returnCondition, 'damaged');
  assert.equal(retry.returnNote, 'Bent leg');
  assert.equal(retry.returnedAt, returned.returnedAt);
});
