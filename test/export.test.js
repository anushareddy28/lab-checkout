import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkoutCsv } from '../src/export.js';

test('quotes equipment and notes and neutralizes spreadsheet formulas', () => {
  const csv = checkoutCsv([{ asset: 'Camera, kit', tag: 'CAM-01', borrower: '=1+1',
    createdAt: '2026-12-18T10:00:00.000Z', due: '2026-12-19', status: 'out', note: 'Cable "A"\nSecond line' }]);
  assert.equal(csv, `"Equipment","Asset tag","Borrower","Checked out (UTC)","Due date","Status","Returned on (UTC)","Checkout notes","Return condition","Return notes"\r\n"Camera, kit","CAM-01","'=1+1","2026-12-18T10:00:00.000Z","2026-12-19","On loan","","Cable ""A""\nSecond line","",""\r\n`);
});
