import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const exec = promisify(execFile);
const uri = process.env.TEST_MONGODB_URI;

test('reports configuration and occupied-port failures before exiting cleanly', { skip: !uri }, async () => {
  const { MongoClient } = await import('mongodb');
  const database = 'lab_checkout_startup_' + randomUUID().replaceAll('-', '');
  const env = { ...process.env, HOST: '127.0.0.1', MONGODB_URI: uri, MONGODB_DATABASE: database };
  const start = port => exec(process.execPath, ['server/index.js'], { env: { ...env, PORT: port }, timeout: 15000 });
  await assert.rejects(start('invalid'), error => error.code === 1 && /PORT must be a number/.test(error.stderr));

  const listener = createServer().listen(0, '127.0.0.1');
  if (!listener.listening) await once(listener, 'listening');
  const cleanup = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await assert.rejects(start(String(listener.address().port)), error => error.code === 1 && /already in use/.test(error.stderr));
  } finally {
    await new Promise(resolve => listener.close(resolve));
    try { await cleanup.db(database).dropDatabase(); } finally { await cleanup.close(); }
  }
});
