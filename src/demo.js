import { InputError, loanStatus, readDueChange, readLoan, readReturn, today } from '../server/loans.js';

const storageKey = 'lab-checkout-demo-v1';

function sampleLoans(now) {
  const dateAt = offset => new Date(+now + offset * 86400000).toISOString();
  return [
    ['Mirrorless camera', 'CAM-04', 'Maya Rao', 0, 'Includes battery and SD card', null],
    ['Digital multimeter', 'EE-17', 'Dev Patel', -2, 'Return both probes', null],
    ['Portable projector', 'AV-02', 'Nina Shah', 3, 'HDMI cable and remote', null],
    ['Tripod', 'CAM-09', 'Alex Kim', 1, 'Quick-release plate', 'good'],
    ['Wireless microphone kit', 'AV-15', 'Samira Khan', 5, '', null],
    ['USB-C docking station', 'IT-08', 'Rohan Das', -1, 'Power adapter included', 'missing-accessories'],
  ].map(([asset, tag, borrower, offset, note, condition], index) => ({
    id: `sample-${index}`, asset, tag, borrower, note, due: dateAt(offset).slice(0, 10),
    createdAt: dateAt(-3 - index), returnedAt: condition ? dateAt(-1) : null,
    returnCondition: condition, returnNote: condition === 'missing-accessories' ? 'USB-C cable missing' : '',
  }));
}

export function createDemoService(storage, clock = () => new Date()) {
  let memory;
  function write(records) {
    memory = records;
    try { storage.setItem(storageKey, JSON.stringify(records)); } catch { /* Demo survives unavailable storage in memory. */ }
  }
  function read() {
    try {
      const stored = JSON.parse(storage.getItem(storageKey));
      if (Array.isArray(stored)) return stored;
    } catch { /* Continue using in-memory demo records. */ }
    if (memory) return memory;
    const records = sampleLoans(clock());
    write(records);
    return records;
  }
  function present(record) {
    return { ...record, status: loanStatus(record, today(clock())) };
  }
  function replace(records, id, update) {
    const index = records.findIndex(record => record.id === id);
    if (index < 0) throw new InputError('Checkout not found.');
    const updated = update(records[index]);
    records[index] = updated;
    write(records);
    return present(updated);
  }
  return {
    async getLoans() {
      const records = read();
      const active = records.filter(loan => !loan.returnedAt);
      const history = records.filter(loan => loan.returnedAt).slice(0, 200);
      const included = new Set([...active, ...history].map(loan => loan.id));
      return { day: today(clock()), loans: records.filter(loan => included.has(loan.id)).map(present) };
    },
    async createLoan(body) {
      const records = read();
      const now = clock();
      const loan = readLoan(body, now);
      if (records.some(record => record.tag === loan.tag && !record.returnedAt)) {
        throw new InputError('This asset is already checked out.', { tag: 'This asset is already checked out.' });
      }
      const record = { ...loan, id: Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join(''), createdAt: now.toISOString(), returnedAt: null };
      write([record, ...records]);
      return present(record);
    },
    async changeDueDate(id, due, previousDue) {
      readDueChange({ due, previousDue }, clock());
      return replace(read(), id, record => {
        if (record.returnedAt) throw new InputError('This checkout has already been returned.');
        if (record.due !== previousDue && record.due !== due) throw new InputError('The due date has changed. Refresh the register and try again.');
        return { ...record, due };
      });
    },
    async returnLoan(id, body) {
      const details = readReturn(body);
      return replace(read(), id, record => record.returnedAt ? record : { ...record, ...details, returnedAt: clock().toISOString() });
    },
  };
}
