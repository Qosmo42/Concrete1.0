// Reads and writes the chat history: customers, conversations, messages.
import { AsyncLocalStorage } from 'node:async_hooks';
import { prisma } from '../db.js';
import { publish } from '../events.js';

const PREVIEW_LENGTH = 200;

// Set while sendAgentReply calls Telegram: it stores the message itself (as AGENT),
// so the automatic outbound recording in ./recording.js must not store it as BOT.
const skipRecording = new AsyncLocalStorage();

export function isRecordingSkipped() {
  return skipRecording.getStore() === true;
}

// Telegram message field -> MessageType. Order matters: an animation message
// also carries a `document` field, so `animation` must be checked first.
const MEDIA_FIELDS = [
  ['animation', 'ANIMATION'],
  ['photo', 'PHOTO'],
  ['voice', 'VOICE'],
  ['audio', 'AUDIO'],
  ['video', 'VIDEO'],
  ['video_note', 'VIDEO_NOTE'],
  ['document', 'DOCUMENT'],
  ['sticker', 'STICKER'],
];

const PREVIEW_LABELS = {
  PHOTO: '[Photo]',
  VOICE: '[Voice message]',
  AUDIO: '[Audio]',
  VIDEO: '[Video]',
  VIDEO_NOTE: '[Video message]',
  DOCUMENT: '[File]',
  STICKER: '[Sticker]',
  ANIMATION: '[GIF]',
  LOCATION: '[Location]',
  CONTACT: '[Contact]',
  OTHER: '[Message]',
};

function toAttachment(file) {
  return {
    fileId: file.file_id,
    fileUniqueId: file.file_unique_id,
    mimeType: file.mime_type ?? null,
    fileName: file.file_name ?? null,
    fileSize: file.file_size ?? null,
    // video_note is square: Telegram gives a single `length`
    width: file.width ?? file.length ?? null,
    height: file.height ?? file.length ?? null,
    duration: file.duration ?? null,
  };
}

/** Maps a Telegram Message to the columns we store. */
export function parseTelegramMessage(msg) {
  const text = msg.text ?? msg.caption ?? null;

  for (const [field, type] of MEDIA_FIELDS) {
    const value = msg[field];
    if (!value) continue;
    // `photo` is an array of sizes, smallest first: keep the largest.
    const file = Array.isArray(value) ? value.at(-1) : value;
    return {
      type,
      text,
      attachment: toAttachment(file),
      metadata: field === 'sticker' ? { emoji: value.emoji ?? null } : null,
    };
  }

  if (msg.text != null) return { type: 'TEXT', text, attachment: null, metadata: null };
  if (msg.location) return { type: 'LOCATION', text, attachment: null, metadata: { location: msg.location } };
  if (msg.contact) return { type: 'CONTACT', text, attachment: null, metadata: { contact: msg.contact } };
  return { type: 'OTHER', text, attachment: null, metadata: { raw: msg } };
}

function previewOf({ type, text }) {
  return text ? text.slice(0, PREVIEW_LENGTH) : PREVIEW_LABELS[type];
}

function profileOf(user) {
  return {
    username: user.username ?? null,
    firstName: user.first_name ?? null,
    lastName: user.last_name ?? null,
  };
}

/**
 * Finds or creates the customer and conversation for a private chat.
 * In a private chat the chat id equals the customer's user id.
 */
async function ensureConversation(tx, chatId, profile, { refreshProfile }) {
  const customer = await tx.customer.upsert({
    where: { telegramUserId: chatId },
    create: { telegramUserId: chatId, ...profile },
    update: refreshProfile ? { ...profile, hasBlockedBot: false } : {},
    select: { id: true },
  });
  return tx.conversation.upsert({
    where: { telegramChatId: chatId },
    create: { telegramChatId: chatId, customerId: customer.id },
    update: {},
  });
}

async function findByTelegramId(tx, conversationId, telegramMessageId) {
  return tx.message.findUnique({
    where: { conversationId_telegramMessageId: { conversationId, telegramMessageId } },
    select: { id: true },
  });
}

/**
 * Stores a message a customer sent to the bot.
 * Returns isNew = false when it was already stored (Telegram redelivery or a retry),
 * so the caller can skip replying twice.
 */
export async function recordInbound(msg) {
  const chatId = BigInt(msg.chat.id);
  const parsed = parseTelegramMessage(msg);
  const sentAt = new Date(msg.date * 1000);

  const result = await prisma.$transaction(async (tx) => {
    const conversation = await ensureConversation(
      tx,
      chatId,
      { ...profileOf(msg.from), languageCode: msg.from.language_code ?? null },
      { refreshProfile: true }
    );

    const existing = await findByTelegramId(tx, conversation.id, msg.message_id);
    if (existing) return { conversation, message: existing, isNew: false };

    const replyTo = msg.reply_to_message
      ? await findByTelegramId(tx, conversation.id, msg.reply_to_message.message_id)
      : null;

    const message = await tx.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'INBOUND',
        senderType: 'CUSTOMER',
        status: 'RECEIVED',
        type: parsed.type,
        text: parsed.text,
        metadata: parsed.metadata ?? undefined,
        telegramMessageId: msg.message_id,
        replyToMessageId: replyTo?.id ?? null,
        sentAt,
        attachments: parsed.attachment ? { create: parsed.attachment } : undefined,
      },
    });

    const updated = await tx.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: sentAt,
        lastInboundAt: sentAt,
        lastMessagePreview: previewOf(parsed),
        unreadCount: { increment: 1 },
        status: 'OPEN', // a customer message reopens PENDING / RESOLVED chats
      },
    });

    return { conversation: updated, message, isNew: true };
  });

  if (result.isNew) publish('message', result.conversation.id);
  return result;
}

/** Applies a customer's edit to the stored message. */
export async function recordInboundEdit(msg) {
  const stored = await prisma.message.findFirst({
    where: {
      telegramMessageId: msg.message_id,
      conversation: { telegramChatId: BigInt(msg.chat.id) },
    },
    select: { id: true, conversationId: true },
  });
  if (!stored) return;

  await prisma.message.update({
    where: { id: stored.id },
    data: {
      text: parseTelegramMessage(msg).text,
      editedAt: new Date((msg.edit_date ?? msg.date) * 1000),
    },
  });
  publish('message', stored.conversationId);
}

/**
 * Stores a message the bot has sent (the Message object Telegram returned).
 * senderType: BOT for automatic replies, AGENT for replies from the web view.
 * An agent reply also hands the chat to that agent: AI auto-reply off,
 * status PENDING (waiting for the customer), assigned to the agent if unassigned.
 * Returns the stored message id.
 */
export async function recordOutbound(msg, { senderType = 'BOT', senderUserId = null } = {}) {
  const chatId = BigInt(msg.chat.id);
  const parsed = parseTelegramMessage(msg);
  const sentAt = new Date(msg.date * 1000);
  const byAgent = senderType === 'AGENT';

  const saved = await prisma.$transaction(async (tx) => {
    const conversation = await ensureConversation(tx, chatId, profileOf(msg.chat), {
      refreshProfile: false,
    });
    const existing = await findByTelegramId(tx, conversation.id, msg.message_id);
    if (existing) return { conversationId: conversation.id, messageId: existing.id, isNew: false };

    const replyTo = msg.reply_to_message
      ? await findByTelegramId(tx, conversation.id, msg.reply_to_message.message_id)
      : null;

    const message = await tx.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'OUTBOUND',
        senderType,
        senderUserId,
        status: 'SENT',
        type: parsed.type,
        text: parsed.text,
        metadata: parsed.metadata ?? undefined,
        telegramMessageId: msg.message_id,
        replyToMessageId: replyTo?.id ?? null,
        sentAt,
        attachments: parsed.attachment ? { create: parsed.attachment } : undefined,
      },
      select: { id: true },
    });

    await tx.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: sentAt,
        lastMessagePreview: previewOf(parsed),
        ...(byAgent && { botEnabled: false, status: 'PENDING' }),
      },
    });
    if (byAgent) {
      await tx.conversation.updateMany({
        where: { id: conversation.id, assignedToId: null },
        data: { assignedToId: senderUserId },
      });
    }

    return { conversationId: conversation.id, messageId: message.id, isNew: true };
  });

  if (saved.isNew) publish('message', saved.conversationId);
  return saved.messageId;
}

/**
 * Sends an agent's text reply from the web view:
 * 1. the bot sends it to the customer's Telegram chat,
 * 2. then it is stored (with Telegram's message id and time).
 * If Telegram refuses it (e.g. the customer blocked the bot), nothing is stored
 * and Telegram's error is thrown. Returns the stored message id.
 */
export async function sendAgentReply(api, { chatId, userId, text, replyToTelegramMessageId }) {
  const options = replyToTelegramMessageId
    ? { reply_parameters: { message_id: replyToTelegramMessageId, allow_sending_without_reply: true } }
    : {};

  const sent = await skipRecording.run(true, () => api.sendMessage(Number(chatId), text, options));
  return recordOutbound(sent, { senderType: 'AGENT', senderUserId: userId });
}

/** Telegram answered 403 "bot was blocked by the user". */
export async function markBotBlocked(chatId) {
  const telegramChatId = BigInt(chatId);
  await prisma.customer.updateMany({
    where: { telegramUserId: telegramChatId },
    data: { hasBlockedBot: true },
  });

  const conversation = await prisma.conversation.findUnique({
    where: { telegramChatId },
    select: { id: true },
  });
  if (conversation) publish('conversation', conversation.id);
}
