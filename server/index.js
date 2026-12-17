import { createApp } from './app.js';
import { connectLoans } from './repository.js';

const { MONGODB_URI, MONGODB_DATABASE = 'lab_checkout', HOST = '127.0.0.1', PORT = '3001' } = process.env;
if (!MONGODB_URI) {
  console.error('Set MONGODB_URI in .env before starting the API.');
  process.exit(1);
}

try {
  const repository = await connectLoans(MONGODB_URI, MONGODB_DATABASE);
  const server = createApp(repository).listen(Number(PORT), HOST, () => {
    console.log(`Lab Checkout listening at http://${HOST}:${PORT}`);
  });
  const shutdown = () => server.close(async () => {
    await repository.close();
    process.exit(0);
  });
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
} catch (error) {
  console.error(`MongoDB startup failed (${error.name}). Check your connection configuration.`);
  process.exitCode = 1;
}
