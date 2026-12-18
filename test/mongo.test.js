import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

test('MongoDB blocks concurrent duplicate loans and persists returns after reconnecting', {
  skip: !process.env.TEST_MONGODB_URI,
}, async () => {
  const { MongoClient } = await import('mongodb');
  const { connectLoans } = await import('../server/repository.js');
  const uri = process.env.TEST_MONGODB_URI;
  const dbName = 'lab_checkout_test_' + randomUUID().replaceAll('-', '');
  let repository;
  try {
    repository = await connectLoans(uri, dbName);
    const now = new Date('2026-12-18T08:00:00Z');
    const value = { asset: 'Projector', tag: 'AV-01', borrower: 'Demo Borrower', due: '2026-12-20', note: '' };
    const concurrent = await Promise.allSettled([repository.create(value, now), repository.create(value, now)]);
    assert.equal(concurrent.filter(entry => entry.status === 'fulfilled').length, 1);
    assert.equal(concurrent.find(entry => entry.status === 'rejected').reason.code, 11000);
    const [record] = await repository.list();
    await repository.markReturned(String(record._id), now);
    await repository.close();
    repository = await connectLoans(uri, dbName);
    assert.equal((await repository.list())[0].returnedAt.toISOString(), now.toISOString());
    await repository.create(value, now);
    assert.equal((await repository.list()).length, 2);
  } finally {
    await repository?.close();
    const cleanup = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    try { await cleanup.db(dbName).dropDatabase(); } finally { await cleanup.close(); }
  }
});


test('retains older active loans when more than two hundred items have been returned', {
  skip: !process.env.TEST_MONGODB_URI,
}, async () => {
  const { MongoClient } = await import('mongodb');
  const { connectLoans } = await import('../server/repository.js');
  const uri = process.env.TEST_MONGODB_URI;
  const dbName = 'lab_checkout_history_' + randomUUID().replaceAll('-', '');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  let repository;
  try {
    repository = await connectLoans(uri, dbName);
    const old = new Date('2026-01-01T00:00:00Z');
    const returnedAt = new Date('2026-12-18T08:00:00Z');
    const fields = { asset: 'Camera', borrower: 'Demo Borrower', due: '2026-01-02', note: '' };
    const active = await repository.create({ ...fields, tag: 'OLD-01' }, old);
    await client.db(dbName).collection('loans').insertMany(Array.from({ length: 205 }, (_, index) => ({
      ...fields, tag: `RET-${index}`, createdAt: new Date(+old + (index + 1) * 1000), returnedAt, open: false,
    })));
    const listed = await repository.list();
    assert.equal(listed.length, 201);
    assert.equal(String(listed.at(-1)._id), String(active._id));
    assert.equal(listed[0].tag, 'RET-204');
    assert.equal(listed.some(record => record.tag === 'RET-0'), false);
  } finally {
    await repository?.close();
    try { await client.db(dbName).dropDatabase(); } finally { await client.close(); }
  }
});
