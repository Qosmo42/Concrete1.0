// /api/conversations: the inbox list, one conversation, status / assignment / AI toggle, mark read.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { HttpError, notFound, parse, uuid, bigintId, idParams } from '../http.js';
import { publish } from '../../events.js';

export const conversationSelect = {
  id: true,
  status: true,
  botEnabled: true,
  unreadCount: true,
  lastMessageAt: true,
  lastMessagePreview: true,
  lastInboundAt: true,
  createdAt: true,
  customer: {
    select: {
      id: true,
      telegramUserId: true,
      username: true,
      firstName: true,
      lastName: true,
      languageCode: true,
      phone: true,
      note: true,
      hasBlockedBot: true,
    },
  },
  assignedTo: { select: { id: true, name: true } },
};

// ── List ─────────────────────────────────────────────────────────────────────

const listQuery = z.object({
  status: z.enum(['OPEN', 'PENDING', 'RESOLVED', 'ALL']).default('OPEN'),
  // "me", "unassigned", "any", or an agent's user id
  assigned: z.union([z.enum(['me', 'unassigned', 'any']), uuid]).default('any'),
  q: z.string().trim().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

// Keyset cursor: the (lastMessageAt, id) of the last conversation on the previous page.
const encodeCursor = (c) => Buffer.from(JSON.stringify([c.lastMessageAt, c.id])).toString('base64url');

function decodeCursor(cursor) {
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    const date = new Date(at);
    if (Number.isNaN(date.getTime()) || !uuid.safeParse(id).success) throw new Error();
    return { lastMessageAt: date, id };
  } catch {
    throw new HttpError(400, 'invalid_cursor');
  }
}

function assignedFilter(assigned, currentUserId) {
  if (assigned === 'any') return undefined;
  if (assigned === 'me') return currentUserId;
  if (assigned === 'unassigned') return null;
  return assigned;
}

function customerSearch(q) {
  const contains = { contains: q, mode: 'insensitive' };
  return {
    OR: [{ firstName: contains }, { lastName: contains }, { username: contains }, { phone: contains }],
  };
}

async function list(req, res) {
  const query = parse(listQuery, req.query);
  const after = query.cursor ? decodeCursor(query.cursor) : null;

  const where = {
    lastMessageAt: { not: null },
    status: query.status === 'ALL' ? undefined : query.status,
    assignedToId: assignedFilter(query.assigned, req.user.id),
    customer: query.q ? customerSearch(query.q) : undefined,
    OR: after
      ? [
          { lastMessageAt: { lt: after.lastMessageAt } },
          { lastMessageAt: after.lastMessageAt, id: { lt: after.id } },
        ]
      : undefined,
  };

  const rows = await prisma.conversation.findMany({
    where,
    orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1, // one extra row tells us whether there is a next page
    select: conversationSelect,
  });

  const items = rows.slice(0, query.limit);
  const nextCursor = rows.length > query.limit ? encodeCursor(items.at(-1)) : null;
  res.json({ items, nextCursor });
}

// ── One conversation ─────────────────────────────────────────────────────────

async function getOne(req, res) {
  const { id } = parse(idParams, req.params);
  const conversation = await prisma.conversation.findUnique({ where: { id }, select: conversationSelect });
  if (!conversation) throw notFound('Conversation');
  res.json({ conversation });
}

const updateBody = z
  .object({
    status: z.enum(['OPEN', 'PENDING', 'RESOLVED']),
    assignedToId: uuid.nullable(),
    botEnabled: z.boolean(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

async function update(req, res) {
  const { id } = parse(idParams, req.params);
  const body = parse(updateBody, req.body);

  if (body.assignedToId) {
    const agent = await prisma.user.findUnique({ where: { id: body.assignedToId } });
    if (!agent?.isActive) throw new HttpError(400, 'invalid_assignee', 'Agent not found or inactive');
  }

  const { count } = await prisma.conversation.updateMany({ where: { id }, data: body });
  if (!count) throw notFound('Conversation');
  publish('conversation', id);

  const conversation = await prisma.conversation.findUnique({ where: { id }, select: conversationSelect });
  res.json({ conversation });
}

// ── Mark read ────────────────────────────────────────────────────────────────

const readBody = z.object({ upToMessageId: bigintId.optional() });

/**
 * Marks messages up to upToMessageId (default: the newest) as read, and
 * recounts unread inbound messages after it.
 */
async function markRead(req, res) {
  const { id } = parse(idParams, req.params);
  const body = parse(readBody, req.body ?? {});

  const conversation = await prisma.$transaction(async (tx) => {
    // Lock the row first so a customer message stored at the same moment is
    // counted either by us or by its own unreadCount increment, never lost.
    const [locked] = await tx.$queryRaw`
      SELECT "lastReadMessageId" FROM conversations WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked) throw notFound('Conversation');

    const newest = await tx.message.findFirst({
      where: { conversationId: id },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    let upTo = body.upToMessageId ?? newest?.id ?? 0n;
    if (locked.lastReadMessageId && locked.lastReadMessageId > upTo) upTo = locked.lastReadMessageId;

    const unreadCount = await tx.message.count({
      where: { conversationId: id, direction: 'INBOUND', id: { gt: upTo } },
    });
    return tx.conversation.update({
      where: { id },
      data: { lastReadMessageId: upTo, unreadCount },
      select: conversationSelect,
    });
  });

  publish('conversation', id);
  res.json({ conversation });
}

export function conversationRoutes() {
  const router = Router();
  router.get('/', list);
  router.get('/:id', getOne);
  router.patch('/:id', update);
  router.post('/:id/read', markRead);
  return router;
}
