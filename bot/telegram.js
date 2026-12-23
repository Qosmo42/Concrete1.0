/**
 * telegram.js — Telegram Bot via Telegraf.js
 * Command: /start, /cari [query], /filter
 * Menyimpan chat history per user ID ke PostgreSQL
 */

const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';
const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);

/**
 * Format jawaban RAG menjadi teks Telegram yang rapi
 * Pakai Markdown: *bold* untuk nama tempat, _italic_ untuk area
 * @param {string} answer - Jawaban mentah dari RAG
 * @param {string[]} sources - Nama file sumber
 */
function cleanAndParseJSON(text) {
  // 1. Try to parse directly
  try {
    return JSON.parse(text.trim());
  } catch (e) {}

  // 2. Clean markdown code blocks if any
  let cleanText = text.trim();
  if (cleanText.startsWith('```')) {
    cleanText = cleanText.replace(/^```[a-zA-Z]*\n?/, '');
    cleanText = cleanText.replace(/\n?```$/, '');
  }
  
  try {
    return JSON.parse(cleanText.trim());
  } catch (e) {}

  // 3. Extract substring between first { and last }
  const start = cleanText.indexOf('{');
  const end = cleanText.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    const candidate = cleanText.substring(start, end + 1);
    try {
      return JSON.parse(candidate);
    } catch (e) {}
  }

  throw new Error("JSON parsing failed");
}

function formatTelegramAnswer(answer, sources, originalQuery) {
  try {
    const data = cleanAndParseJSON(answer);
    
    if (!data || !Array.isArray(data.places) || data.places.length === 0) {
      throw new Error("Invalid JSON structure or empty places");
    }

    const queryText = data.query_echo || originalQuery || "Rekomendasi";
    let formatted = `🔍 *Hasil untuk: "${queryText}"*\n\n`;

    const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

    data.places.forEach((place, index) => {
      const emoji = numberEmojis[index] || '📍';
      const rating = place.rating || '4.5';
      const budget = place.budget || 'Rp 30-60rb';
      const address = place.alamat || '';
      const area = place.area || '';
      const review = place.review || '';
      const mapsQuery = place.maps_query || `${place.nama} ${area}`;
      
      const encodedQuery = encodeURIComponent(mapsQuery.trim());
      const mapsLink = `https://maps.google.com/?q=${encodedQuery}`;

      formatted += `${emoji} *${place.nama}*\n`;
      
      if (address && area) {
        formatted += `📍 ${address}, ${area}\n`;
      } else if (address || area) {
        formatted += `📍 ${address || area}\n`;
      }

      formatted += `⭐ ${rating} | 💰 ${budget}\n`;
      formatted += `✨ ${review}\n`;
      formatted += `🗺 [Lihat di Maps](${mapsLink})\n\n`;
    });

    formatted += `_Ketik /cari [query lain] untuk cari lagi_`;
    return formatted;

  } catch (error) {
    console.warn("[JSON Fallback] Gagal parse JSON dari RAG engine, menggunakan teks biasa:", error.message);
    
    let formatted = answer;
    if (sources && sources.length > 0) {
      const sourceNames = sources
        .map(s => `• ${s.replace(/_/g, ' ').replace('.txt', '').trim()}`)
        .join('\n');
      formatted += `\n\n📍 *Sumber ulasan:*\n${sourceNames}`;
    }
    return formatted;
  }
}

/**
 * Kirim query ke RAG engine dan return hasilnya
 * @param {string} query - Query pengguna
 * @param {string} sessionId - ID sesi unik per user
 */
async function queryRAG(query, sessionId) {
  const res = await axios.post(
    `${PYTHON_API_URL}/query`,
    { query, session_id: sessionId },
    { timeout: 90000 } // 90s — Ollama LLaMA3 bisa butuh 30-60s terutama setelah cold start
  );
  return res.data;
}

// ============================================================
// COMMAND: /start
// Sambutan + panduan penggunaan
// ============================================================
bot.start(async (ctx) => {
  const name = ctx.from.first_name || 'Sobat';
  await ctx.replyWithMarkdown(
    `Halo, *${name}*\\! Gue *NongkrongCek Anywhere* 👋☕\n\n` +
    `Gue bisa bantu lo nemuin tempat nongkrong & hidden gems di Jakarta\\.\n\n` +
    `*Cara pakai:*\n` +
    `• /cari \`cafe wifi kencang jakarta selatan\`\n` +
    `• /cari \`hidden gem outdoor budget 50rb\`\n` +
    `• /filter — pilih filter area & vibe\n\n` +
    `Atau langsung aja ketik pertanyaan lo\\! 💬`
  );
});

// ============================================================
// COMMAND: /cari [query]
// Kirim ke RAG engine dan tampilkan hasil dengan format rapi
// ============================================================
bot.command('cari', async (ctx) => {
  const query = ctx.message.text.replace('/cari', '').trim();

  if (!query) {
    return ctx.reply(
      '⚠️ Tulis query setelah /cari\n\nContoh: /cari cafe cozy buat nugas di Jakarta Selatan'
    );
  }

  const sessionId = `tg_${ctx.from.id}`;
  const loadingMsg = await ctx.reply('🔍 Lagi nyari yang paling cocok buat lo...');

  try {
    // Langsung query API

    const { answer, sources, response_time_ms } = await queryRAG(query, sessionId);
    const formatted = formatTelegramAnswer(answer, sources, query);

    // Hapus pesan loading dengan aman
    try {
      await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
    } catch (e) {
      console.warn('[Loading Msg Info] Loading message already deleted or not found');
    }

    // Kirim hasil
    if (formatted.includes('"places"') || formatted.includes('{"')) {
      await ctx.reply(`${formatted}\n\n⏱ _${response_time_ms}ms_`);
    } else {
      await ctx.replyWithMarkdown(`${formatted}\n\n⏱ _${response_time_ms}ms_`);
    }

    // (History disimpan otomatis oleh API)

  } catch (err) {
    try {
      await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
    } catch (e) {}
    console.error('[TG /cari ERROR]', err.message);
    await ctx.reply('⚠️ Aduh, ada gangguan nih. Coba beberapa saat lagi ya!');
  }
});

// ============================================================
// COMMAND: /filter
// Inline keyboard dengan pilihan area & vibe
// ============================================================
bot.command('filter', async (ctx) => {
  await ctx.reply(
    '🗺 Pilih area atau vibe yang lo mau:',
    Markup.inlineKeyboard([
      [
        Markup.button.callback('📍 Jakarta Selatan', 'filter_jaksel'),
        Markup.button.callback('📍 Jakarta Pusat', 'filter_jakpus')
      ],
      [
        Markup.button.callback('📍 Jakarta Utara', 'filter_jakut'),
        Markup.button.callback('📍 Jakarta Barat', 'filter_jakbar')
      ],
      [
        Markup.button.callback('💰 Budget Hemat', 'filter_budget'),
        Markup.button.callback('💎 Hidden Gem', 'filter_hidden')
      ],
      [
        Markup.button.callback('📶 WiFi Kencang', 'filter_wifi'),
        Markup.button.callback('🌿 Outdoor Vibes', 'filter_outdoor')
      ]
    ])
  );
});

// Handler untuk setiap tombol filter inline keyboard
const filterQueries = {
  filter_jaksel: 'tempat nongkrong terbaik di Jakarta Selatan',
  filter_jakpus: 'tempat nongkrong terbaik di Jakarta Pusat',
  filter_jakut: 'tempat nongkrong terbaik di Jakarta Utara',
  filter_jakbar: 'tempat nongkrong terbaik di Jakarta Barat',
  filter_budget: 'cafe enak budget hemat di bawah 50 ribu Jakarta',
  filter_hidden: 'hidden gem cafe tersembunyi di Jakarta',
  filter_wifi: 'cafe wifi kencang cocok buat kerja atau nugas Jakarta',
  filter_outdoor: 'tempat nongkrong outdoor vibes bagus Jakarta'
};

// Daftarkan semua action filter inline keyboard
Object.entries(filterQueries).forEach(([action, query]) => {
  bot.action(action, async (ctx) => {
    await ctx.answerCbQuery('🔍 Mencari...');
    const sessionId = `tg_${ctx.from.id}`;
    const loadingMsg = await ctx.reply(`🔍 Nyari: "${query}"...`);

    try {
      const { answer, sources, response_time_ms } = await queryRAG(query, sessionId);
      const formatted = formatTelegramAnswer(answer, sources, query);

      try {
        await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
      } catch (e) {}

      if (formatted.includes('"places"') || formatted.includes('{"')) {
        await ctx.reply(`${formatted}\n\n⏱ _${response_time_ms}ms_`);
      } else {
        await ctx.replyWithMarkdown(`${formatted}\n\n⏱ _${response_time_ms}ms_`);
      }
    } catch (err) {
      try {
        await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
      } catch (e) {}
      console.error('[TG action ERROR]', err.message);
      await ctx.reply('⚠️ Gagal mengambil rekomendasi. Coba lagi ya!');
    }
  });
});

// ============================================================
// HANDLER: Pesan teks biasa (bukan command)
// Langsung kirim ke RAG sebagai pertanyaan natural
// ============================================================
bot.on('text', async (ctx) => {
  // Skip kalau ini adalah command (sudah dihandle di atas)
  if (ctx.message.text.startsWith('/')) return;

  const query = ctx.message.text.trim();
  const sessionId = `tg_${ctx.from.id}`;
  const loadingMsg = await ctx.reply('🔍 Bentar gue cariin...');

  try {
    const { answer, sources, response_time_ms } = await queryRAG(query, sessionId);
    const formatted = formatTelegramAnswer(answer, sources, query);

    try {
      await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
    } catch (e) {}

    if (formatted.includes('"places"') || formatted.includes('{"')) {
      await ctx.reply(`${formatted}\n\n⏱ _${response_time_ms}ms_`);
    } else {
      await ctx.replyWithMarkdown(`${formatted}\n\n⏱ _${response_time_ms}ms_`);
    }

  } catch (err) {
    try {
      await ctx.telegram.deleteMessage(ctx.chat.id, loadingMsg.message_id);
    } catch (e) {}
    console.error('[TG text ERROR]', err.message);
    await ctx.reply('⚠️ Ada masalah koneksi ke RAG engine. Coba lagi ya!');
  }
});

// Launch bot
bot.launch();
console.log('✓ Telegram Bot aktif dan siap menerima pesan!');
console.log('  Tekan Ctrl+C untuk stop.');

// Graceful shutdown
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
