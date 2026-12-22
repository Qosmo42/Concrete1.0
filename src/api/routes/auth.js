// /api/auth: log in, log out, current user, change own password.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { HttpError, parse, email } from '../http.js';
import {
  hashPassword,
  verifyPassword,
  verifyAgainstDummy,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
} from '../../auth/passwords.js';
import { startSession, endSession, revokeUserSessions, requireAuth } from '../../auth/sessions.js';
import { loginRetryAfter, recordLoginFailure, clearLoginFailures } from '../../auth/loginLimiter.js';

const newPassword = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

const loginBody = z.object({
  email,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword,
});

const publicUser = ({ id, email, name, role }) => ({ id, email, name, role });

async function login(req, res) {
  const { email, password } = parse(loginBody, req.body);

  const retryAfter = loginRetryAfter(req.ip, email);
  if (retryAfter) {
    res.set('Retry-After', String(retryAfter));
    throw new HttpError(429, 'too_many_attempts', 'Too many failed logins. Try again later.');
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyAgainstDummy(password);

  // Same answer for unknown email, wrong password and deactivated account.
  if (!valid || !user.isActive) {
    recordLoginFailure(req.ip, email);
    throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect.');
  }

  clearLoginFailures(req.ip, email);
  await startSession(res, user.id, req);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.json({ user: publicUser(user) });
}

async function logout(req, res) {
  await endSession(res, req.session);
  res.sendStatus(204);
}

function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

async function changePassword(req, res) {
  const body = parse(changePasswordBody, req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id } });

  if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'wrong_password', 'Current password is incorrect.');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(body.newPassword) },
  });
  // Log out other browsers; keep this one.
  await revokeUserSessions(user.id, { exceptSessionId: req.session.id });
  res.sendStatus(204);
}

export function authRoutes() {
  const router = Router();
  router.post('/login', login);
  router.post('/logout', logout);
  router.get('/me', requireAuth, me);
  router.post('/password', requireAuth, changePassword);
  return router;
}
