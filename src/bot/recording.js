// Stores every private-chat message the bot receives or sends.
import {
  recordInbound,
  recordInboundEdit,
  recordOutbound,
  markBotBlocked,
  isRecordingSkipped,
} from './chatStore.js';

// API methods whose result is a Message (or Message[]) the bot sent to a chat.
const SEND_METHODS = new Set([
  'sendMessage', 'sendPhoto', 'sendAudio', 'sendDocument', 'sendVideo', 'sendAnimation',
  'sendVoice', 'sendVideoNote', 'sendSticker', 'sendLocation', 'sendVenue', 'sendContact',
  'sendDice', 'sendPoll', 'sendMediaGroup', 'forwardMessage',
]);

function isBlockedError(res) {
  return !res.ok && res.error_code === 403 && /blocked/i.test(res.description ?? '');
}

/** Wraps every Bot API call: stores what the bot sends (AI replies, notices, ...). */
async function recordOutgoing(prev, method, payload, signal) {
  const res = await prev(method, payload, signal);

  try {
    // Agent replies from the web view are stored by sendAgentReply itself.
    if (res.ok && SEND_METHODS.has(method) && !isRecordingSkipped()) {
      for (const sent of [res.result].flat()) {
        if (sent?.chat?.type === 'private') await recordOutbound(sent, { senderType: 'BOT' });
      }
    } else if (isBlockedError(res)) {
      await markBotBlocked(payload.chat_id);
    }
  } catch (err) {
    // The message was delivered; never fail the send because storing it failed.
    console.error(`[Store] Could not record outgoing ${method}:`, err);
  }
  return res;
}

/** Stores a customer's message before any bot handler runs. */
async function recordIncoming(ctx, next) {
  if (ctx.chat.type !== 'private') return next();

  const { conversation, isNew } = await recordInbound(ctx.message);
  if (!isNew) return; // already handled: Telegram redelivery or a retried update
  if (!conversation.botEnabled) return; // a human agent has taken over this chat
  await next();
}

async function recordEdit(ctx) {
  if (ctx.chat.type === 'private') await recordInboundEdit(ctx.editedMessage);
}

/** Call once, right after creating the bot and before registering handlers. */
export function installRecording(bot) {
  bot.api.config.use(recordOutgoing);
  bot.on('edited_message', recordEdit);
  bot.on('message', recordIncoming);
}
