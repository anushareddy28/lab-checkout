import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getLoans, createLoan } from '../src/api.js';

test('describes a network failure and timeout in actionable language', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(getLoans(), /Check your connection/);
  fetch.mock.mockImplementation(async () => { throw new DOMException('Timed out', 'TimeoutError'); });
  await assert.rejects(createLoan({}), /Refresh the register before retrying/);
});

test('preserves server-side field errors for checkout validation', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    message: 'Check the highlighted fields.', fields: { tag: 'Already checked out.' },
  }), { status: 409 }));
  await assert.rejects(createLoan({}), error => error.fields.tag === 'Already checked out.');
});


test('rejects incomplete or unexpected JSON instead of rendering a broken register', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ loans: [] })));
  await assert.rejects(getLoans(), /incomplete data/);
  fetch.mock.mockImplementation(async () => new Response(JSON.stringify([])));
  await assert.rejects(getLoans(), /unexpected response/);
});
