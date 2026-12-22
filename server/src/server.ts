import http from 'http';
import app from './app';
import { env } from './config/env';
import { connectDB } from './config/db';
import { initSocket } from './sockets';
import { startWorkers } from './workers/start';

async function start() {
  await connectDB();

  const server = http.createServer(app);
  initSocket(server);

  server.listen(env.port, () => {
    console.log(`Server running on http://localhost:${env.port}`);
  });

  // optional: run background jobs in this same process (free hosting)
  if (env.runWorker) {
    startWorkers().catch((err) => console.error('Workers failed to start:', err));
  }
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});