// /api/customers: agent-editable customer details (internal note, phone).
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { notFound, parse, idParams } from '../http.js';
import { publish } from '../../events.js';

const updateBody = z
  .object({
    note: z.string().trim().max(5000).nullable(),
    phone: z.string().trim().max(32).nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

async function update(req, res) {
  const { id } = parse(idParams, req.params);
  const body = parse(updateBody, req.body);

  const { count } = await prisma.customer.updateMany({ where: { id }, data: body });
  if (!count) throw notFound('Customer');

  const customer = await prisma.customer.findUnique({
    where: { id },
    select: {
      id: true,
      username: true,
      firstName: true,
      lastName: true,
      phone: true,
      note: true,
      conversations: { select: { id: true } },
    },
  });
  const { conversations, ...fields } = customer;
  for (const conversation of conversations) publish('conversation', conversation.id);
  res.json({ customer: fields });
}

export function customerRoutes() {
  const router = Router();
  router.patch('/:id', update);
  return router;
}
