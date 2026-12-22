import { config } from './config.js';
import { initDbAndSeed } from './db/index.js';
import { createApp } from './app.js';

const db = initDbAndSeed(config.dbFile);
const app = createApp(db);

const server = app.listen(config.port, () => {
  console.log(`[FinFlow] API 服务已启动：http://localhost:${config.port}  (env=${config.isProd ? 'production' : 'development'})`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
