interface Bucket {
  count: number;
  resetAt: number;
}

export interface TurnAllowance {
  allowed: boolean;
  paid: boolean;
}

export const LIMITS = {
  windowMs: 10 * 60 * 1000,
  maxMessageChars: 1500,
  maxEssayChars: 8000,
  maxTitleChars: 120,
  chatHardPerIp: 24,
  chatHardPerSession: 16,
  chatPaidPerIp: 8,
  chatPaidPerSession: 6,
  experimentHardPerIp: 3,
  experimentPaidPerIp: 1,
  sessionHardPerIp: 40,
  maxSessions: 240,
  dayMs: 24 * 60 * 60 * 1000,
  groqPaidPerDay: 200,
} as const;

const buckets = new Map<string, Bucket>();

export function resetRateLimits(): void {
  buckets.clear();
}

export function resetShortWindows(): void {
  for (const key of buckets.keys()) {
    if (!key.startsWith("groq-day:")) buckets.delete(key);
  }
}

function paidDailyOpen(now: number): boolean {
  return peek("groq-day:paid", LIMITS.groqPaidPerDay, now);
}

function hitPaidDaily(now: number): void {
  hit("groq-day:paid", LIMITS.dayMs, now);
}

export function paidGroqCallsUsed(): number {
  const current = buckets.get("groq-day:paid");
  if (!current || current.resetAt <= Date.now()) return 0;
  return current.count;
}

export function consumePaidGroqCall(): boolean {
  const now = Date.now();
  if (!paidDailyOpen(now)) return false;
  hitPaidDaily(now);
  return true;
}

function peek(key: string, limit: number, now: number): boolean {
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) return true;
  return current.count < limit;
}

function hit(key: string, windowMs: number, now: number): void {
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  current.count += 1;
}

export function takeChatTurn(ip: string, sessionId: string): TurnAllowance {
  const now = Date.now();
  const ipKey = `chat-hard-ip:${ip || "unknown"}`;
  const sessionKey = `chat-hard-session:${sessionId || "unknown"}`;
  if (!peek(ipKey, LIMITS.chatHardPerIp, now) || !peek(sessionKey, LIMITS.chatHardPerSession, now)) {
    return { allowed: false, paid: false };
  }

  hit(ipKey, LIMITS.windowMs, now);
  hit(sessionKey, LIMITS.windowMs, now);

  const paidIp = `chat-paid-ip:${ip || "unknown"}`;
  const paidSession = `chat-paid-session:${sessionId || "unknown"}`;
  const paid =
    peek(paidIp, LIMITS.chatPaidPerIp, now) &&
    peek(paidSession, LIMITS.chatPaidPerSession, now) &&
    paidDailyOpen(now);
  if (paid) {
    hit(paidIp, LIMITS.windowMs, now);
    hit(paidSession, LIMITS.windowMs, now);
  }
  return { allowed: true, paid };
}

export function takeSession(ip: string): boolean {
  const now = Date.now();
  const key = `session-hard-ip:${ip || "unknown"}`;
  if (!peek(key, LIMITS.sessionHardPerIp, now)) return false;
  hit(key, LIMITS.windowMs, now);
  return true;
}

export function takeExperiment(ip: string): TurnAllowance {
  const now = Date.now();
  const hardKey = `experiment-hard-ip:${ip || "unknown"}`;
  if (!peek(hardKey, LIMITS.experimentHardPerIp, now)) {
    return { allowed: false, paid: false };
  }
  hit(hardKey, LIMITS.windowMs, now);

  const paidKey = `experiment-paid-ip:${ip || "unknown"}`;
  const paid = peek(paidKey, LIMITS.experimentPaidPerIp, now) && paidDailyOpen(now);
  if (paid) hit(paidKey, LIMITS.windowMs, now);
  return { allowed: true, paid };
}

export function clientKey(ip: string | undefined, route: string): string {
  return `${route}:${ip || "unknown"}`;
}
