require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const cron = require('node-cron');
const { Telegraf } = require('telegraf');

const token = process.env.BOT_TOKEN;
if (!token) {
  console.error('Missing BOT_TOKEN. Copy .env.example to .env and add the token from BotFather.');
  process.exit(1);
}

const bot = new Telegraf(token);
const subscribersPath = path.join(__dirname, 'subscribers.json');
const checklist = [
  '11B',
  'Jockey cap',
  'Water bottle',
  'E pack',
  'Formation patch',
  'Rank patch',
];

function readSubscribers() {
  try {
    const ids = JSON.parse(fs.readFileSync(subscribersPath, 'utf8'));
    return new Set(ids.map(String));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Could not read subscribers.json:', error);
    return new Set();
  }
}

const subscribers = readSubscribers();

function saveSubscribers() {
  fs.writeFileSync(subscribersPath, JSON.stringify([...subscribers], null, 2));
}

function checklistMessage() {
  return checklist.map((item) => `- ${item}`).join('\n');
}

function morningMessage() {
  return `wakey wakey bring ur \n\n${checklistMessage()}`;
}

bot.start((ctx) => {
  const chatId = String(ctx.chat.id);
  if (!subscribers.has(chatId)) {
    subscribers.add(chatId);
    saveSubscribers();
  }
  return ctx.reply(`i'll remind u to bring these items everyday at 0530H\n\n${checklistMessage()}\n\nsend /stop to unsubscribe`);
});

bot.command('stop', (ctx) => {
  subscribers.delete(String(ctx.chat.id));
  saveSubscribers();
  return ctx.reply('Daily reminders stopped. Send /start to sign up again.');
});

bot.command('checklist', (ctx) => ctx.reply(checklistMessage()));

cron.schedule('30 5 * * *', async () => {
  for (const chatId of [...subscribers]) {
    try {
      await bot.telegram.sendMessage(chatId, morningMessage());
    } catch (error) {
      console.error(`Could not send reminder to chat ${chatId}:`, error.message);
      if (error.response?.error_code === 403) {
        subscribers.delete(chatId);
        saveSubscribers();
      }
    }
  }
}, { timezone: 'Asia/Singapore' });

bot.launch().then(() => console.log('Bot is running. Daily reminder time: 5:30 a.m. Asia/Singapore.'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
