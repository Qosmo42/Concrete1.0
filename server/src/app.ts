import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import authRoutes from './routes/auth.routes';
import workspaceRoutes from './routes/workspace.routes';
import { workspaceProjectRouter, projectRouter } from './routes/project.routes';
import { activityRouter } from './routes/activity.routes';
import taskRoutes from './routes/task.routes';
import notificationRoutes from './routes/notification.routes';
import { errorHandler } from './middleware/errorHandler';

const app = express();

// behind Render's proxy: needed for correct client IPs (rate limiting) and https detection
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { 'upgrade-insecure-requests': null },
    },
  })
);
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);

// specific workspace sub-routes BEFORE '/api/workspaces'
app.use('/api/workspaces/:id/projects', workspaceProjectRouter);
app.use('/api/workspaces/:id/activity', activityRouter);
app.use('/api/workspaces', workspaceRoutes);

app.use('/api/projects', projectRouter);
app.use('/api/tasks', taskRoutes);
app.use('/api/notifications', notificationRoutes);

// serve the built React app (if it exists) with an SPA fallback
const clientDist = process.env.CLIENT_DIST || path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(path.join(clientDist, 'index.html'))) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use(errorHandler);

export default app;