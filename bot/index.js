/**
 * index.js — Entry point Docker untuk bot service
 * Menjalankan WhatsApp bot (Express webhook) dan Telegram bot secara bersamaan
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

console.log('======================================');
console.log(' NongkrongCek Bot Service Starting...');
console.log('======================================');

// Jalankan kedua bot secara concurrent dalam satu proses
require('./whatsapp');
require('./telegram');
