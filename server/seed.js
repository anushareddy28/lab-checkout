import { connectLoans } from './repository.js';
import { today } from './loans.js';

const { MONGODB_URI, MONGODB_DATABASE = 'lab_checkout' } = process.env;
if (!MONGODB_URI) throw new Error('Set MONGODB_URI before seeding.');
const repo = await connectLoans(MONGODB_URI, MONGODB_DATABASE);
try {
  if ((await repo.list()).length) throw new Error('Seed requires an empty database.');
  const now = new Date();
  const samples = [
    ['Mirrorless camera', 'CAM-04', 'Maya Rao', 3, 'Includes battery and SD card', false],
    ['Digital multimeter', 'EE-17', 'Dev Patel', -2, 'Return both probes', false],
    ['Portable projector', 'AV-02', 'Nina Shah', 5, '', false],
    ['Tripod', 'CAM-09', 'Alex Kim', 1, '', true],
  ];
  for (const [asset, tag, borrower, offset, note, returned] of samples) {
    const due = today(new Date(+now + offset * 86400000));
    const record = await repo.create({ asset, tag, borrower, due, note }, new Date(+now - 3 * 86400000));
    if (returned) await repo.markReturned(String(record._id), now);
  }
  console.log('Four fictional loans added.');
} finally {
  await repo.close();
}
