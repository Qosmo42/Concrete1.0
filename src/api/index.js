// The web view's JSON API, mounted at /api.
//
//   POST   /auth/login                      { email, password }       -> sets session cookie
//   POST   /auth/logout
//   GET    /auth/me
//   POST   /auth/password                   { currentPassword, newPassword }
//
//   GET    /conversations                   ?status&assigned&q&cursor&limit
//   GET    /conversations/:id
//   PATCH  /conversations/:id               { status?, assignedToId?, botEnabled? }
//   POST   /conversations/:id/read          { upToMessageId? }
//   GET    /conversations/:id/messages      ?before|after&limit
//   POST   /conversations/:id/messages      { text, replyToMessageId? }
//
//   PATCH  /customers/:id                   { note?, phone? }
//   GET    /attachments/:id                 -> file stream
//   GET    /events                          -> Server-Sent Events: { type, conversationId }
//   GET    /agents                          active users, for assigning chats
//
//   GET    /users                           (admin)
//   POST   /users                           (admin) { email, name, password, role? }
//   PATCH  /users/:id                       (admin) { name?, role?, isActive?, password? }
import { Router, json } from 'express';
import { loadSession, requireAuth, requireAdmin } from '../auth/sessions.js';
import { notFoundHandler, errorHandler } from './http.js';
import { authRoutes } from './routes/auth.js';
import { conversationRoutes } from './routes/conversations.js';
import { messageRoutes } from './routes/messages.js';
import { customerRoutes } from './routes/customers.js';
import { attachmentRoutes } from './routes/attachments.js';
import { userRoutes } from './routes/users.js';
import { eventRoutes } from './routes/events.js';
import { agentRoutes } from './routes/agents.js';

export function createApiRouter({ bot }) {
  const router = Router();

  router.use(json({ limit: '100kb' }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store'); // API answers are per-user and change constantly
    next();
  });
  router.use(loadSession);

  router.use('/auth', authRoutes());
  router.use('/conversations/:id/messages', requireAuth, messageRoutes({ bot }));
  router.use('/conversations', requireAuth, conversationRoutes());
  router.use('/customers', requireAuth, customerRoutes());
  router.use('/attachments', requireAuth, attachmentRoutes({ bot }));
  router.use('/events', requireAuth, eventRoutes());
  router.use('/agents', requireAuth, agentRoutes());
  router.use('/users', requireAuth, requireAdmin, userRoutes());

  router.use(notFoundHandler);
  router.use(errorHandler);
  return router;
}
