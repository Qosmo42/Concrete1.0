/**
 * whatsapp.js — WhatsApp Bot via whatsapp-web.js
 * 
 * Mode:
 *  - Pesan PRIBADI: merespons semua pesan secara langsung (seperti sebelumnya)
 *  - Pesan GRUP:    hanya merespons jika diawali dengan "!cari " atau "@NongkrongCek"
 * 
 * Setup:
 *  - Pertama kali jalan, akan muncul QR Code di terminal.
 *  - Scan sekali pakai nomor HP khusus bot.
 *  - Sesi disimpan otomatis di folder .wwebjs_auth (tidak perlu scan ulang).
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8001';

// ============================================================
// Inisialisasi Client whatsapp-web.js
// LocalAuth otomatis menyimpan sesi agar tidak perlu scan QR ulang
// ============================================================
const client = new Client({
  authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu'
    ]
  }
});

// ============================================================
// FORMAT HELPERS
// ============================================================
function cleanAndParseJSON(text) {
  try { return JSON.parse(text.trim()); } catch (e) {}

  let cleanText = text.trim();
  if (cleanText.startsWith('```')) {
    cleanText = cleanText.replace(/^```[a-zA-Z]*\n?/, '');
    cleanText = cleanText.replace(/\n?```$/, '');
  }
  try { return JSON.parse(cleanText.trim()); } catch (e) {}

  const start = cleanText.indexOf('{');
  const end = cleanText.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try { return JSON.parse(cleanText.substring(start, end + 1)); } catch (e) {}
  }

  throw new Error('JSON parsing failed');
}

function formatWhatsAppAnswer(answer, sources, originalQuery) {
  try {
    const data = cleanAndParseJSON(answer);

    if (!data || !Array.isArray(data.places) || data.places.length === 0) {
      throw new Error('Invalid JSON structure or empty places');
    }

    const queryText = data.query_echo || originalQuery || 'Rekomendasi';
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
      formatted += `🗺 Lihat di Maps: ${mapsLink}\n\n`;
    });

    formatted += `_Ketik *!cari [query]* untuk cari lagi_`;
    return formatted;

  } catch (error) {
    console.warn('[WA JSON Fallback] Gagal parse JSON, pakai teks biasa:', error.message);
    return answer;
  }
}

function truncateForWA(text) {
  if (text.length <= 1500) return text;
  return text.substring(0, 1480) + '...\n\n_(jawaban dipotong)_';
}

// ============================================================
// QUERY KE RAG ENGINE
// ============================================================
async function queryRAG(query, sessionId) {
  const res = await axios.post(
    `${PYTHON_API_URL}/query`,
    { query, session_id: sessionId },
    { timeout: 60000 }
  );
  return res.data;
}

// ============================================================
// EVENT: QR Code — scan pakai HP sekali saja
// ============================================================
client.on('qr', (qr) => {
  console.log('\n======================================');
  console.log('  SCAN QR CODE INI DI WHATSAPP HP LO');
  console.log('======================================\n');
  qrcode.generate(qr, { small: true });
  console.log('\nScan sekali, sesi tersimpan otomatis.');
  console.log('Bot tidak akan minta scan lagi saat restart!\n');
});

// ============================================================
// EVENT: Ready — bot sudah terhubung
// ============================================================
client.on('ready', () => {
  console.log('✓ WhatsApp Bot siap! Bisa dipakai di chat pribadi maupun GRUP.');
});

// ============================================================
// EVENT: Auth Failure
// ============================================================
client.on('auth_failure', (msg) => {
  console.error('❌ WhatsApp auth gagal:', msg);
  console.error('   Hapus folder .wwebjs_auth dan restart untuk scan ulang QR.');
});

// ============================================================
// EVENT: Disconnected
// ============================================================
client.on('disconnected', (reason) => {
  console.warn('⚠️ WhatsApp terputus:', reason);
});

// ============================================================
// EVENT: Message — handler utama untuk pribadi & grup
// ============================================================
client.on('message', async (msg) => {
  // Abaikan pesan dari bot sendiri
  if (msg.fromMe) return;

  const chat = await msg.getChat();
  const isGroup = chat.isGroup;
  const body = msg.body.trim();

  let query = null;

  if (isGroup) {
    // ---- MODE GRUP: hanya respons jika diawali "!cari " ----
    if (body.toLowerCase().startsWith('!cari ')) {
      query = body.replace(/^!cari\s+/i, '').trim();
    } else {
      // Di grup, abaikan pesan yang tidak pakai !cari
      return;
    }
  } else {
    // ---- MODE PRIBADI: respons semua pesan ----
    if (body.toLowerCase() === 'halo' || body === '') {
      await msg.reply(
        'Halo! Gue NongkrongCek 👋\n\n' +
        'Tanya aja mau nongkrong di mana, gue kasih rekomendasi yang pas buat lo.\n\n' +
        'Contoh:\n' +
        '• "cafe wifi kencang Jakarta Selatan budget 50rb"\n' +
        '• "hidden gem outdoor vibes buat nugas"\n' +
        '• "tempat nongkrong malam yang masih buka"\n\n' +
        'Let\'s go! 🔥'
      );
      return;
    }
    query = body.replace(/^!cari\s+/i, '').trim();
  }

  if (!query) return;

  // Kirim status "sedang mengetik..." agar terlihat natural
  await chat.sendStateTyping();

  // Session ID berbeda untuk grup vs pribadi
  const senderId = msg.from; // format: "6281234567890@c.us" atau "120363xxx@g.us"
  const sessionId = `wa_${senderId.replace(/\W/g, '')}`;

  try {
    // Query dikirim langsung ke API (RAG chain otomatis simpan ke db)

    console.log(`[WA${isGroup ? ' GRUP' : ''}] ${chat.name || senderId} → "${query.substring(0, 60)}..."`);

    const { answer, sources } = await queryRAG(query, sessionId);
    const formatted = formatWhatsAppAnswer(answer, sources, query);
    const reply = truncateForWA(formatted);

    // API sudah menyimpan history, jadi tidak perlu saveWAHistory lagi

    // Balas pesan (di grup, msg.reply akan otomatis menge-quote pesan user)
    await msg.reply(reply);

  } catch (err) {
    console.error('[WA ERROR]', err.message);
    await msg.reply('⚠️ Aduh, lagi ada gangguan nih. Coba lagi ya beberapa saat.');
  }
});

// ============================================================
// INISIALISASI
// ============================================================
console.log('⏳ Menginisialisasi WhatsApp client (Puppeteer)...\n');
client.initialize();
