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
    await loans.createIndex({ createdAt: -1, _id: -1 });

    return {
      async list() {
        return loans.find().sort({ createdAt: -1, _id: -1 }).limit(200).toArray();
      },
      async create(value, now) {
        const record = { ...value, createdAt: now, returnedAt: null, open: true };
        const result = await loans.insertOne(record);
        return { ...record, _id: result.insertedId };
      },
      async markReturned(id, now) {
        const _id = new ObjectId(id);
        // The open-state predicate makes concurrent returns settle on the same timestamp.
        const result = await loans.findOneAndUpdate(
          { _id, open: true },
          { $set: { returnedAt: now, open: false } },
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
