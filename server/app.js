import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { InputError, loanStatus, readDueChange, readLoan, readReturn, today } from './loans.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

function present(loan, day) {
  return {
    id: String(loan._id),
    asset: loan.asset,
    tag: loan.tag,
    borrower: loan.borrower,
    due: loan.due,
    note: loan.note ?? '',
    createdAt: loan.createdAt,
    returnedAt: loan.returnedAt ?? null,
    returnCondition: loan.returnCondition ?? null,
    returnNote: loan.returnNote ?? '',
    status: loanStatus(loan, day),
  };
}

function route(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}

export function createApp(repository, clock = () => new Date()) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', express.json({ limit: '8kb' }));

  app.get('/api/health', route(async (_req, res) => {
    try {
      await repository.ping();
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'unavailable', message: 'The database is unavailable.' });
    }
  }));

  app.get('/api/loans', route(async (_req, res) => {
    const day = today(clock());
    const loans = await repository.list();
    res.json({ day, loans: loans.map(loan => present(loan, day)) });
  }));

  app.post('/api/loans', route(async (req, res) => {
    if (!req.is('application/json')) {
      return res.status(415).json({ message: 'Send checkout data as application/json.' });
    }
    const now = clock();
    const payload = readLoan(req.body, now);
    const loan = await repository.create(payload, now);
    res.status(201).json(present(loan, today(now)));
  }));

  app.patch('/api/loans/:id/due', route(async (req, res) => {
    if (!/^[0-9a-f]{24}$/i.test(req.params.id)) throw new InputError('Invalid checkout ID.');
    if (!req.is('application/json')) return res.status(415).json({ message: 'Send due date data as application/json.' });
    const now = clock();
    const { due, previousDue } = readDueChange(req.body, now);
    const loan = await repository.changeDue(req.params.id, due, previousDue);
    if (!loan) return res.status(404).json({ message: 'Checkout not found.' });
    if (loan.returnedAt) return res.status(409).json({ message: 'This checkout has already been returned.' });
    if (loan.due !== due) return res.status(409).json({ message: 'The due date has changed. Refresh the register and try again.' });
    res.json(present(loan, today(now)));
  }));

  app.patch('/api/loans/:id/return', route(async (req, res) => {
    if (!/^[0-9a-f]{24}$/i.test(req.params.id)) {
      throw new InputError('Invalid checkout ID.');
    }
    const now = clock();
    if (req.is('*/*') && !req.is('application/json')) {
      return res.status(415).json({ message: 'Send return data as application/json.' });
    }
    const details = readReturn(req.body);
    const loan = await repository.markReturned(req.params.id, now, details);
    if (!loan) return res.status(404).json({ message: 'Checkout not found.' });
    res.json(present(loan, today(now)));
  }));

  app.use('/api', (_req, res) => res.status(404).json({ message: 'Endpoint not found.' }));
  if (existsSync(dist)) app.use(express.static(dist));
  app.use((error, _req, res, _next) => {
    if (error instanceof InputError) {
      return res.status(400).json({ message: error.message, fields: error.fields });
    }
    if (error.code === 11000) {
      const message = 'This asset is already checked out.';
      return res.status(409).json({ message, fields: { tag: message } });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ message: 'The request is not valid JSON.' });
    }
    if (error.type === 'charset.unsupported' || error.type === 'encoding.unsupported') {
      return res.status(415).json({ message: 'The request encoding is unsupported.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ message: 'The request is too large.' });
    }
    if (['MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoServerSelectionError', 'MongoTopologyClosedError'].includes(error.name)) {
      return res.status(503).json({ message: 'The database is temporarily unavailable. Refresh the register before retrying.' });
    }
    console.error('API error:', error.name);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  });
  return app;
}
