import http from 'http';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import {
  apiLimiter,
  corsMiddleware,
  errorHandler,
  helmetMiddleware,
} from './middleware/security.js';
import { seedInitialData } from './utils/seed.js';
import { createSocketServer } from './socket/index.js';
import { createAuthRouter } from './routes/auth.js';
import { createRoomsRouter } from './routes/rooms.js';
import { createMessagesRouter } from './routes/messages.js';
import { createFilesRouter } from './routes/files.js';
import { createWhiteboardRouter } from './routes/whiteboard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function bootstrap() {
  await connectDB();
  await seedInitialData();

  const app = express();
  const httpServer = http.createServer(app);
  const { io, getActivePeersMap, getOnlineUserIds } = createSocketServer(httpServer);

  app.set('trust proxy', 1);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'huddleup-rtc',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(getOnlineUserIds));
  app.use('/api/rooms', createRoomsRouter(getActivePeersMap, io, getOnlineUserIds));
  app.use('/api/messages', createMessagesRouter(io));
  app.use('/api/files', createFilesRouter(io));
  app.use('/api/whiteboard', createWhiteboardRouter(io));

  // Serve built client in production if present
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);

  httpServer.listen(env.port, () => {
    console.log(`[Server] HuddleUp MERN + Socket.io server listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log('\n[Server] Shutting down gracefully...');
    httpServer.close();
    await disconnectDB();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[Fatal] Startup failed:', err);
  process.exit(1);
});
