// /api/conversations/:id/messages: chat history and agent replies.
import { Router } from 'express';
import { GrammyError } from 'grammy';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { HttpError, notFound, parse, bigintId, idParams } from '../http.js';
import { sendAgentReply } from '../../bot/chatStore.js';

const TELEGRAM_TEXT_LIMIT = 4096;

const messageSelect = {
  id: true,
  direction: true,
  senderType: true,
  type: true,
  status: true,
  text: true,
  metadata: true,
  errorMessage: true,
  replyToMessageId: true,
  sentAt: true,
  editedAt: true,
  senderUser: { select: { id: true, name: true } },
  // Files are downloaded through GET /api/attachments/:id
  attachments: {
    select: { id: true, mimeType: true, fileName: true, fileSize: true, width: true, height: true, duration: true },
  },
};

async function findConversation(id, select = { id: true }) {
  const conversation = await prisma.conversation.findUnique({ where: { id }, select });
  if (!conversation) throw notFound('Conversation');
  return conversation;
}

// ── History ──────────────────────────────────────────────────────────────────

const listQuery = z
  .object({
    before: bigintId.optional(), // older page: messages with id < before
    after: bigintId.optional(), // newer: messages with id > after
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => !(q.before && q.after), 'Use either before or after, not both');

/**
 * Returns messages oldest-first.
 * - No cursor: the newest page.
 * - before=<id>: the page before it ("load older").
 * - after=<id>: messages newer than it.
 * hasMore tells whether more messages exist in that direction.
 */
async function list(req, res) {
  const { id } = parse(idParams, req.params);
  const query = parse(listQuery, req.query);
  await findConversation(id);

  const newerFirst = !query.after;
  const rows = await prisma.message.findMany({
    where: {
      conversationId: id,
      id: query.after ? { gt: query.after } : query.before ? { lt: query.before } : undefined,
    },
    orderBy: { id: newerFirst ? 'desc' : 'asc' },
    take: query.limit + 1,
    select: messageSelect,
  });

  const hasMore = rows.length > query.limit;
  const items = rows.slice(0, query.limit);
  if (newerFirst) items.reverse();
  res.json({ items, hasMore });
}

// ── Reply ────────────────────────────────────────────────────────────────────

const sendBody = z.object({
  text: z.string().trim().min(1).max(TELEGRAM_TEXT_LIMIT),
  replyToMessageId: bigintId.optional(),
});

/**
 * Sends a text reply to the customer as the logged-in agent: the bot sends it
 * to the customer's Telegram chat, then it is stored.
 * 201 with the stored message; 502 with Telegram's reason when Telegram refused it
 * (nothing is stored then).
 */
const send = (bot) => async (req, res) => {
  const { id } = parse(idParams, req.params);
  const body = parse(sendBody, req.body);
  const conversation = await findConversation(id, { telegramChatId: true });

  const replyTo = body.replyToMessageId
    ? await prisma.message.findFirst({
        where: { id: body.replyToMessageId, conversationId: id },
        select: { telegramMessageId: true },
      })
    : null;
  if (body.replyToMessageId && !replyTo) throw notFound('Reply-to message');

  let messageId;
  try {
    messageId = await sendAgentReply(bot.api, {
      chatId: conversation.telegramChatId,
      userId: req.user.id,
      text: body.text,
      replyToTelegramMessageId: replyTo?.telegramMessageId,
    });
  } catch (err) {
    if (err instanceof GrammyError) throw new HttpError(502, 'telegram_error', err.description);
    throw err;
  }

  const message = await prisma.message.findUnique({ where: { id: messageId }, select: messageSelect });
  res.status(201).json({ message });
};

export function messageRoutes({ bot }) {
  const router = Router({ mergeParams: true });
  router.get('/', list);
  router.post('/', send(bot));
  return router;
}
