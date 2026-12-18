import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkoutCsv } from '../src/export.js';

test('quotes equipment and notes and neutralizes spreadsheet formulas', () => {
  const csv = checkoutCsv([{ asset: 'Camera, kit', tag: 'CAM-01', borrower: '=1+1',
    due: '2026-12-19', status: 'out', note: 'Cable "A"\nSecond line' }]);
  assert.equal(csv, `"Equipment","Asset tag","Borrower","Due date","Status","Returned on","Notes"\r\n"Camera, kit","CAM-01","'=1+1","2026-12-19","out","","Cable ""A""\nSecond line"\r\n`);
});
