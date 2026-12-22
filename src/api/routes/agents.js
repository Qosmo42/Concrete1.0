// /api/agents: active teammates, for the "assign to" picker (any logged-in user).
import { Router } from 'express';
import { prisma } from '../../db.js';

async function list(req, res) {
  const agents = await prisma.user.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
  res.json({ items: agents });
}

export function agentRoutes() {
  const router = Router();
  router.get('/', list);
  return router;
}
