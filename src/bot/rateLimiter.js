const DAILY_LIMIT = 25;
const COOLDOWN_MS = 3000; // 3 seconds
const MAX_HISTORY_MESSAGES = 6; // Last 6 messages (3 user/model turns)

// Map<userId, { lastMessageAt: number, dateKey: string, count: number }>
const userUsage = new Map();

// Map<userId, Array<{ role: 'user' | 'model', parts: Array<object> }>>
const conversationHistory = new Map();

/**
 * Returns the current YYYY-MM-DD date string in Asia/Phnom_Penh timezone.
 */
function getTodayKey() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Checks whether a user is allowed to make an AI request (cooldown + daily cap).
 * Does not increment the daily counter until recordRequest() is called.
 * @param {number|string} userId
 * @returns {{ allowed: boolean, reason?: 'cooldown' | 'daily_limit' }}
 */
export function checkRateLimit(userId) {
  const key = String(userId);
  const now = Date.now();
  const today = getTodayKey();
  let entry = userUsage.get(key);

  if (!entry) {
    entry = { lastMessageAt: 0, dateKey: today, count: 0 };
    userUsage.set(key, entry);
  }

  // Reset daily counter at midnight (Phnom Penh time)
  if (entry.dateKey !== today) {
    entry.dateKey = today;
    entry.count = 0;
  }

  if (now - entry.lastMessageAt < COOLDOWN_MS) {
    return { allowed: false, reason: 'cooldown' };
  }

  if (entry.count >= DAILY_LIMIT) {
    return { allowed: false, reason: 'daily_limit' };
  }

  return { allowed: true };
}

/**
 * Records a request against the user's cooldown timer and daily quota.
 * @param {number|string} userId
 */
export function recordRequest(userId) {
  const key = String(userId);
  const now = Date.now();
  const today = getTodayKey();
  let entry = userUsage.get(key);

  if (!entry || entry.dateKey !== today) {
    entry = { lastMessageAt: now, dateKey: today, count: 1 };
    userUsage.set(key, entry);
    return;
  }

  entry.lastMessageAt = now;
  entry.count += 1;
}

/**
 * Returns a copy of the user's recent conversation history (max 6 messages).
 * @param {number|string} userId
 */
export function getHistory(userId) {
  return [...(conversationHistory.get(String(userId)) ?? [])];
}

/**
 * Appends a user+model turn to the user's conversation history, keeping only the last 6 messages.
 * Note: For voice messages, pass a concise text placeholder in history to avoid re-sending audio bytes.
 * @param {number|string} userId
 * @param {string} userText
 * @param {string} modelText
 */
export function addTurnToHistory(userId, userText, modelText) {
  const key = String(userId);
  const history = conversationHistory.get(key) ?? [];

  history.push({ role: 'user', parts: [{ text: userText }] });
  history.push({ role: 'model', parts: [{ text: modelText }] });

  if (history.length > MAX_HISTORY_MESSAGES) {
    history.splice(0, history.length - MAX_HISTORY_MESSAGES);
  }

  conversationHistory.set(key, history);
}

/**
 * Clears conversation history for a specific user.
 * @param {number|string} userId
 */
export function clearHistory(userId) {
  conversationHistory.delete(String(userId));
}
