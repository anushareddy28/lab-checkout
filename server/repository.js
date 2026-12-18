import { MongoClient, ObjectId } from 'mongodb';

export async function connectLoans(uri, database) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const loans = client.db(database).collection('loans');
    await loans.createIndex({ tag: 1 }, {
      name: 'one_open_loan_per_tag',
      unique: true,
      partialFilterExpression: { open: true },
    });
    await loans.createIndex({ open: 1, createdAt: -1, _id: -1 });

    return {
      ping: () => client.db(database).command({ ping: 1 }),
      async list() {
        const order = { createdAt: -1, _id: -1 };
        const [active, history] = await Promise.all([
          loans.find({ open: true }).sort(order).toArray(),
          loans.find({ open: false }).sort(order).limit(200).toArray(),
        ]);
        // A concurrent return can appear in both reads. Prefer its returned state.
        const records = new Map([...active, ...history].map(loan => [String(loan._id), loan]));
        return [...records.values()].sort((a, b) => +b.createdAt - +a.createdAt || String(b._id).localeCompare(String(a._id)));
      },
      async create(value, now) {
        const record = { ...value, createdAt: now, returnedAt: null, open: true };
        const result = await loans.insertOne(record);
        return { ...record, _id: result.insertedId };
      },
      async changeDue(id, due, previousDue) {
        const _id = new ObjectId(id);
        const result = await loans.findOneAndUpdate(
          { _id, open: true, due: previousDue },
          { $set: { due } },
          { returnDocument: 'after' },
        );
        return result ?? loans.findOne({ _id });
      },
      async markReturned(id, now, details = {}) {
        const _id = new ObjectId(id);
        // The open-state predicate makes concurrent returns settle on the same timestamp.
        const result = await loans.findOneAndUpdate(
          { _id, open: true },
          { $set: { ...details, returnedAt: now, open: false } },
          { returnDocument: 'after' },
        );
        return result ?? loans.findOne({ _id });
      },
      close: () => client.close(),
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}
