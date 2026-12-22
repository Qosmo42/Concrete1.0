import { google } from 'googleapis';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes (300,000 ms)

let cachedCatalog = null;
let cacheTimestamp = 0;

function getSheetsClient() {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!clientEmail || !privateKey) {
    throw new Error('Missing GOOGLE_SERVICE_ACCOUNT_EMAIL or GOOGLE_PRIVATE_KEY in environment.');
  }

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  return google.sheets({ version: 'v4', auth });
}

function getSpreadsheetId() {
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheetId) {
    throw new Error('Missing GOOGLE_SHEET_ID in environment.');
  }
  return sheetId;
}

/**
 * Formats rows from Products!A2:D100 into a readable catalog string for the AI.
 * Columns: Product Name | Price | Stock Status | Notes/Details
 */
function formatCatalogRows(rows) {
  if (!rows || rows.length === 0) {
    return 'No products are currently listed in the catalog.';
  }

  const items = rows
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row, index) => {
      const [name = 'Unnamed Product', price = 'N/A', stock = 'Unknown', notes = ''] = row;
      const details = String(notes).trim();
      return `${index + 1}. Product: ${String(name).trim()} | Price: ${String(price).trim()} | Stock: ${String(stock).trim()}${details ? ` | Notes: ${details}` : ''}`;
    });

  return items.length > 0
    ? items.join('\n')
    : 'No products are currently listed in the catalog.';
}

/**
 * Fetches the product catalog from Google Sheets, using a 5-minute in-memory cache.
 * @param {boolean} forceReload - Bypass cache and fetch fresh data from Google Sheets.
 * @returns {Promise<string>} Formatted product catalog text.
 */
export async function getProductCatalog(forceReload = false) {
  const now = Date.now();
  if (!forceReload && cachedCatalog !== null && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedCatalog;
  }

  const sheets = getSheetsClient();
  const spreadsheetId = getSpreadsheetId();

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Products!A2:D100',
  });

  const formatted = formatCatalogRows(response.data.values);
  cachedCatalog = formatted;
  cacheTimestamp = now;

  return formatted;
}

/**
 * Clears the cached catalog and immediately re-fetches from Google Sheets.
 * @returns {Promise<string>} Freshly fetched product catalog text.
 */
export async function reloadProductCatalog() {
  cachedCatalog = null;
  cacheTimestamp = 0;
  return getProductCatalog(true);
}

/**
 * Formats the current date/time in Asia/Phnom_Penh timezone.
 */
function getPhnomPenhTimestamp() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date());
}

/**
 * Appends a confirmed customer order to the Orders tab (columns A:G).
 * Columns: Timestamp (Phnom Penh time) | Telegram User ID | Customer Name | Phone Number | Delivery Location | Product | Quantity
 */
export async function appendOrder({
  telegramUserId,
  customerName,
  phone,
  location,
  product,
  quantity,
}) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSpreadsheetId();
  const timestamp = getPhnomPenhTimestamp();

  const row = [
    timestamp,
    String(telegramUserId),
    String(customerName),
    String(phone),
    String(location),
    String(product),
    String(quantity),
  ];

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: 'Orders!A:G',
    valueInputOption: 'USER_ENTERED',
    requestBody: {
      values: [row],
    },
  });

  return { timestamp, row };
}
