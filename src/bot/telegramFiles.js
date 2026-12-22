// Downloading files customers sent to the bot (voice notes, photos, documents).
import { config } from '../config.js';

/**
 * Fetches a file from Telegram by the file_path that getFile returned.
 * The URL contains the bot token: use it only on the server, never send it to a browser.
 * Telegram's Bot API serves files up to 20 MB.
 */
export async function fetchTelegramFile(filePath) {
  const { apiRoot, token } = config.telegram;
  const res = await fetch(`${apiRoot}/file/bot${token}/${filePath}`);
  if (!res.ok) {
    throw new Error(`Failed to download Telegram file: ${res.status} ${res.statusText}`);
  }
  return res;
}

/** Downloads a whole Telegram file into memory. */
export async function downloadTelegramFile(filePath) {
  const res = await fetchTelegramFile(filePath);
  return Buffer.from(await res.arrayBuffer());
}
