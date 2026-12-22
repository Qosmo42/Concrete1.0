// /api/users: admins manage who can log in to the web view.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { HttpError, notFound, parse, email, idParams } from '../http.js';
import { hashPassword, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '../../auth/passwords.js';
import { revokeUserSessions } from '../../auth/sessions.js';

const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
};

const password = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
const name = z.string().trim().min(1).max(100);
const role = z.enum(['ADMIN', 'AGENT']);

const createBody = z.object({ email, name, password, role: role.default('AGENT') });

const updateBody = z
  .object({ name, role, isActive: z.boolean(), password })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

async function list(req, res) {
  const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' }, select: userSelect });
  res.json({ items: users });
}

async function create(req, res) {
  const body = parse(createBody, req.body);
  try {
    const user = await prisma.user.create({
      data: {
        email: body.email,
        name: body.name,
        role: body.role,
        passwordHash: await hashPassword(body.password),
      },
      select: userSelect,
    });
    res.status(201).json({ user });
  } catch (err) {
    if (err?.code === 'P2002') throw new HttpError(409, 'email_taken', 'A user with this email already exists');
    throw err;
  }
}

async function update(req, res) {
  const { id } = parse(idParams, req.params);
  const body = parse(updateBody, req.body);

  // An admin cannot lock themself out.
  if (id === req.user.id && (body.isActive === false || body.role === 'AGENT')) {
    throw new HttpError(400, 'cannot_demote_self', 'You cannot deactivate or demote your own account');
  }

  const { password, ...fields } = body;
  const data = password ? { ...fields, passwordHash: await hashPassword(password) } : fields;

  const { count } = await prisma.user.updateMany({ where: { id }, data });
  if (!count) throw notFound('User');

  // Deactivated or password reset by an admin: log the user out everywhere.
  if (body.isActive === false || password) await revokeUserSessions(id);

  const user = await prisma.user.findUnique({ where: { id }, select: userSelect });
  res.json({ user });
}

export function userRoutes() {
  const router = Router();
  router.get('/', list);
  router.post('/', create);
  router.patch('/:id', update);
  return router;
}
