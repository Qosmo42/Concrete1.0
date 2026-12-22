import 'dotenv/config';

const list = (v) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const language = process.env.LANGUAGE === 'fa' ? 'fa' : 'en';

export const loc = (v) => (typeof v === 'string' ? v : v?.[language] ?? v?.en ?? '');

export default {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  guildId: process.env.GUILD_ID || null,
  language,

  brand: {
    name: 'Unique Tickets',
    footer: 'Unique Tickets • UniqueProject-X',
    color: 0xf5b83d,
    success: 0x22c55e,
    danger: 0xef4444,
    info: 0x38bdf8,
    banner: /^https?:\/\//.test(process.env.BANNER_URL ?? '') ? process.env.BANNER_URL : null,
    thumbnail: /^https?:\/\//.test(process.env.LOGO_URL ?? '') ? process.env.LOGO_URL : null,
  },

  supportRoleIds: list(process.env.SUPPORT_ROLE_IDS),
  ticketCategoryId: process.env.TICKET_CATEGORY_ID || null,
  closedCategoryId: process.env.CLOSED_CATEGORY_ID || null,
  logChannelId: process.env.LOG_CHANNEL_ID || null,

  maxOpenPerUser: 2,
  cooldownSeconds: 30,
  autoCloseHours: 72,
  allowUserClose: true,
  deleteDelaySeconds: 5,
  dmTranscript: true,
  ratingEnabled: true,
  transcriptMaxMessages: 2000,

  categories: [
    {
      id: 'support',
      emoji: '🛠️',
      label: { en: 'General Support', fa: 'پشتیبانی عمومی' },
      description: { en: 'Questions, help and general issues', fa: 'سوال، راهنمایی و مشکلات عمومی' },
    },
    {
      id: 'bug',
      emoji: '🐞',
      label: { en: 'Bug Report', fa: 'گزارش باگ' },
      description: { en: 'Something is broken? Tell us', fa: 'مشکل یا باگی پیدا کردی؟ بگو' },
    },
    {
      id: 'billing',
      emoji: '💳',
      label: { en: 'Billing & Purchases', fa: 'خرید و پرداخت' },
      description: { en: 'Payments, orders and refunds', fa: 'پرداخت، سفارش و بازگشت وجه' },
    },
    {
      id: 'report',
      emoji: '🚨',
      label: { en: 'Report a Member', fa: 'گزارش کاربر' },
      description: { en: 'Report rule-breaking or abuse', fa: 'گزارش تخلف یا رفتار نامناسب' },
    },
    {
      id: 'partner',
      emoji: '🤝',
      label: { en: 'Partnership', fa: 'همکاری' },
      description: { en: 'Business & partnership requests', fa: 'درخواست همکاری و پارتنرشیپ' },
    },
  ],
};
