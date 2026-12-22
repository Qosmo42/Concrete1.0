import { connectDB } from './config/db';
import { startWorkers } from './workers/start';

connectDB()
  .then(startWorkers)
  .catch((err) => {
    console.error('Worker failed to start:', err);
    process.exit(1);
  });