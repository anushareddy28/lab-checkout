import { once } from 'node:events';
import { createApp } from './app.js';
import { connectLoans } from './repository.js';

const { MONGODB_URI, MONGODB_DATABASE = 'lab_checkout', HOST = '127.0.0.1', PORT = '3001' } = process.env;
const port = Number(PORT);
if (!MONGODB_URI?.trim()) {
  console.error('Set MONGODB_URI in .env before starting the API.');
  process.exit(1);
}
if (!/^\d+$/.test(PORT) || !Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be a number between 1 and 65535.');
  process.exit(1);
}

let repository;
try {
  repository = await connectLoans(MONGODB_URI, MONGODB_DATABASE);
  const server = createApp(repository).listen(port, HOST);
  await once(server, 'listening');
  console.log(`Lab Checkout listening at http://${HOST}:${port}`);

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    server.close(async error => {
      try {
        await repository.close();
        if (error) throw error;
      } catch (failure) {
        console.error(`Shutdown failed (${failure.name}).`);
        process.exitCode = 1;
      }
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
} catch (error) {
  if (repository) await repository.close();
  if (error.code === 'EADDRINUSE') console.error(`Port ${port} is already in use. Choose a different PORT.`);
  else console.error(`Server startup failed (${error.name}). Check your connection configuration.`);
  process.exitCode = 1;
}
