// The Telegram bot: AI customer support handlers.
// Every message in and out is stored by ./recording.js before these handlers run.
import { Bot } from 'grammy';
import { config } from '../config.js';
import { installRecording } from './recording.js';
import { downloadTelegramFile } from './telegramFiles.js';
import { reloadProductCatalog, appendOrder } from './sheets.js';
import { generateReply } from './gemini.js';
import {
  checkRateLimit,
  recordRequest,
  getHistory,
  addTurnToHistory,
} from './rateLimiter.js';

const MAX_TEXT_LENGTH = 500;
const MAX_VOICE_SECONDS = 25;

export const bot = new Bot(config.telegram.token, {
  client: { apiRoot: config.telegram.apiRoot },
});

installRecording(bot);

const DAILY_LIMIT_MESSAGE =
  'សូមអភ័យទោស! អ្នកបានប្រើប្រាស់ចំនួនសារអតិបរមាសម្រាប់ថ្ងៃនេះរួចហើយ (25 សារ/ថ្ងៃ)។ សូមព្យាយាមម្តងទៀតនៅថ្ងៃស្អែក។\n' +
  'Sorry! You have reached your daily limit of 25 messages. Please try again tomorrow.';

function formatCustomerName(from) {
  if (!from) return 'Unknown Customer';
  const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim();
  const handle = from.username ? `@${from.username}` : '';
  if (fullName && handle) return `${fullName} (${handle})`;
  return fullName || handle || `User ${from.id}`;
}

async function sendFormattedReply(ctx, text) {
  try {
    await ctx.reply(text, { parse_mode: 'HTML' });
  } catch (err) {
    console.warn('[Telegram] HTML parse failed, falling back to plain text:', err.message);
    await ctx.reply(text);
  }
}

async function processCustomerMessage(ctx, payload) {
  const userId = ctx.from?.id;
  if (!userId) return;

  const limit = checkRateLimit(userId);
  if (!limit.allowed) {
    if (limit.reason === 'cooldown') {
      // Silently ignore rapid spam bursts (< 3 seconds)
      return;
    }
    if (limit.reason === 'daily_limit') {
      await ctx.reply(DAILY_LIMIT_MESSAGE);
      return;
    }
  }

  recordRequest(userId);

  try {
    await ctx.replyWithChatAction('typing');
  } catch {
    // Non-fatal if chat action fails
  }

  const history = getHistory(userId);
  const customerName = formatCustomerName(ctx.from);

  const { replyText, userHistoryText } = await generateReply({
    history,
    ...payload,
    onSaveOrder: async ({ phone, location, product, quantity }) => {
      return appendOrder({
        telegramUserId: userId,
        customerName,
        phone,
        location,
        product,
        quantity,
      });
    },
  });

  addTurnToHistory(userId, userHistoryText, replyText);
  await sendFormattedReply(ctx, replyText);
}

// /start command
bot.command('start', async (ctx) => {
  await ctx.reply(
    'សួស្តី! សូមស្វាគមន៍មកកាន់ហាងរបស់យើង។ លោកអ្នកអាចសួរអំពីផលិតផល តម្លៃ ឬធ្វើការបញ្ជាទិញជាអក្សរ ឬសារសំឡេងបាន។\n\n' +
      'Hello! Welcome to our shop. Feel free to ask about our products, prices, or place an order via text or voice message!'
  );
});

// /reload admin command: clears 5-minute product catalog cache and re-fetches immediately
bot.command('reload', async (ctx) => {
  const adminId = config.telegram.adminTelegramId;
  if (!adminId || String(ctx.from?.id) !== String(adminId).trim()) {
    await ctx.reply('⛔ Unauthorized: This command is restricted to the admin.');
    return;
  }

  try {
    const catalog = await reloadProductCatalog();
    const lines = catalog.startsWith('No products') ? 0 : catalog.split('\n').length;
    await ctx.reply(`✅ Product catalog reloaded successfully (${lines} item(s) loaded).`);
  } catch (err) {
    console.error('[/reload] Failed to reload catalog:', err);
    await ctx.reply('❌ Failed to reload product catalog. Check server logs and Google Sheets credentials.');
  }
});

// Handle text messages
bot.on('message:text', async (ctx) => {
  const text = ctx.message.text;

  // Ignore unrecognized slash commands so they don't consume AI quota
  if (text.startsWith('/')) return;

  if (text.length > MAX_TEXT_LENGTH) {
    await ctx.reply(
      `សូមអភ័យទោស! សាររបស់អ្នកវែងពេក (អតិបរមា ${MAX_TEXT_LENGTH} តួអក្សរ)។ សូមសរសេរឱ្យខ្លីជាងនេះ។\n` +
        `Sorry! Your message is too long (max ${MAX_TEXT_LENGTH} characters). Please keep it shorter.`
    );
    return;
  }

  await processCustomerMessage(ctx, { text });
});

// Handle voice messages (Voice-In -> Text-Out)
bot.on('message:voice', async (ctx) => {
  const voice = ctx.message.voice;

  // Check duration BEFORE downloading
  if (voice.duration > MAX_VOICE_SECONDS) {
    await ctx.reply(
      `សូមអភ័យទោស! សារសំឡេងរបស់អ្នកវែងពេក (អតិបរមា ${MAX_VOICE_SECONDS} វិនាទី)។ សូមផ្ញើសារសំឡេងខ្លីជាងនេះ ឬសរសេរជាអក្សរ។\n` +
        `Sorry! Your voice message is too long (max ${MAX_VOICE_SECONDS} seconds). Please send a shorter voice note or type your message.`
    );
    return;
  }

  const file = await ctx.getFile();
  if (!file.file_path) {
    await ctx.reply('Sorry, I could not download that voice message. Please try again.');
    return;
  }

  const audioBuffer = await downloadTelegramFile(file.file_path);
  await processCustomerMessage(ctx, {
    audioBuffer,
    audioMimeType: voice.mime_type || 'audio/ogg',
  });
});

// Errors thrown by these handlers are logged by ./webhook.js, which also marks the update FAILED.
