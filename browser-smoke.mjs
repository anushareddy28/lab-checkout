import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import { chromium } from 'playwright';

const mongoUri = process.env.TEST_MONGODB_URI;
if (!mongoUri) throw new Error('Set TEST_MONGODB_URI to a MongoDB server for the browser test.');

const database = 'lab_checkout_browser_' + randomUUID().replaceAll('-', '');
const mongo = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });

async function reservePort() {
  const listener = createServer();
  return new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const { port } = listener.address();
      listener.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function waitForApi(base, server) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (server.failure || server.exitCode !== null) throw new Error('The application exited during startup.');
    const response = await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response?.ok) return;
    await delay(100);
  }
  throw new Error('The application API did not become ready.');
}

const port = await reservePort();
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, MONGODB_URI: mongoUri, MONGODB_DATABASE: database, HOST: '127.0.0.1', PORT: String(port) },
  stdio: 'inherit',
});
server.once('error', error => { server.failure = error; });
const stopped = new Promise(resolve => server.once('close', resolve));
let browser;

try {
  await waitForApi(base, server);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 820 }, hasTouch: true });
  page.setDefaultTimeout(7000);
  await page.route('**/api/loans', route => route.abort(), { times: 1 });
  await page.goto(base);
  await page.getByRole('alert').getByText('Could not reach the checkout service.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'New checkout' }).isEnabled(), false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('No checkouts yet.').waitFor();

  const serverDay = await (await fetch(base + '/api/loans')).json();
  async function createCheckout(tag, equipment = 'Camera kit') {
    await page.getByRole('button', { name: 'New checkout' }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Equipment name').fill(equipment);
    await form.getByLabel('Asset tag').fill(tag);
    await form.getByLabel('Borrower').fill('Test Borrower');
    await form.getByLabel('Notes', { exact: false }).fill(equipment === 'Tripod' ? 'Travel bag' : 'SD card');
    await form.getByLabel('Due date').fill(serverDay.day);
    await form.getByRole('button', { name: 'Create checkout' }).click();
    return form;
  }

  const first = await createCheckout('CAM-01');
  await first.waitFor({ state: 'hidden' });
  const row = page.getByRole('row').filter({ hasText: 'CAM-01' });
  await row.getByText('On loan', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Due today', exact: true }).click();
  await row.getByText('On loan', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'All checkouts', exact: true }).click();
  assert.ok(await page.locator('.table-scroll').evaluate(element => element.scrollWidth <= element.clientWidth));
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await row.getByText('On loan', { exact: true }).waitFor();

  const duplicate = await createCheckout('cam-01');
  await duplicate.getByRole('alert').getByText('This asset is already checked out.').waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('name') === 'tag');
  await duplicate.getByRole('button', { name: 'Cancel', exact: true }).click();

  const tomorrow = new Date(`${serverDay.day}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const due = tomorrow.toISOString().slice(0, 10);
  await row.getByRole('button', { name: 'Change due date', exact: true }).click();
  const dueDialog = page.getByRole('dialog');
  await dueDialog.getByLabel('Due date', { exact: true }).fill(due);
  await dueDialog.getByRole('button', { name: 'Save due date' }).click();
  await dueDialog.waitFor({ state: 'hidden' });
  await page.getByText('Camera kit due date updated.', { exact: true }).waitFor();
  assert.equal((await mongo.db(database).collection('loans').findOne({ tag: 'CAM-01' })).due, due);
  await row.getByRole('button', { name: 'Return', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Return condition').selectOption('damaged');
  await page.getByRole('dialog').getByLabel('Return notes', { exact: false }).fill('Lens cap missing');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm return' }).click();
  await row.getByText('Returned', { exact: true }).waitFor();
  await page.reload();
  await row.getByText('Returned', { exact: true }).waitFor();

  const recorded = await mongo.db(database).collection('loans').findOne({ tag: 'CAM-01' });
  assert.ok(recorded?.returnedAt instanceof Date);
  assert.equal(recorded.open, false);
  assert.equal(recorded.returnCondition, 'damaged');
  assert.equal(recorded.returnNote, 'Lens cap missing');

  const next = await createCheckout('CAM-01');
  await next.waitFor({ state: 'hidden' });
  assert.equal(await mongo.db(database).collection('loans').countDocuments({ tag: 'CAM-01' }), 2);
  const tripod = await createCheckout('TR-02', 'Tripod');
  await tripod.waitFor({ state: 'hidden' });
  assert.ok((await page.getByRole('row').nth(1).innerText()).includes('TR-02'));
  await page.getByLabel('Sort checkouts').selectOption('equipment');
  assert.ok((await page.getByRole('row').nth(1).innerText()).includes('CAM-01'));
  await page.getByRole('button', { name: 'Active', exact: true }).click();
  const search = page.getByLabel('Search equipment, asset tag, borrower or notes');
  await search.fill('missing item');
  await page.getByText('No checkouts match these filters.').waitFor();
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await search.fill('Travel bag');
  await page.getByRole('row').filter({ hasText: 'TR-02' }).waitFor();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const download = await downloading;
  const contents = await readFile(await download.path(), 'utf8');
  assert.ok(contents.includes('TR-02'));
  assert.ok(!contents.includes('CAM-01'));
  console.log('Browser workflow passed: checkout, duplicate rejection, return, reload, reissue, sorting and filtered CSV export against MongoDB.');
} finally {
  try {
    await browser?.close();
  } finally {
    if (server.exitCode === null) server.kill();
    await stopped;
    try { await mongo.db(database).dropDatabase(); }
    finally { await mongo.close(); }
  }
}
