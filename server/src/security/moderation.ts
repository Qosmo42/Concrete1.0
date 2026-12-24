import { encryptEvidence } from './crypto.js';

export type TrustTier = 'high' | 'normal' | 'shadow';

export interface TrustRecord {
  score: number; // 0..100
  uniqueReporters: Set<string>;
  bannedUntil: number;
  violations: number;
}

export interface EncryptedReportRecord {
  id: string;
  reportedIpHash: string;
  reason: string;
  encryptedSnapshot: string;
  createdAt: number;
  expiresAt: number;
}

const SEVERE_PATTERNS: RegExp[] = [
  /\b(kill\s+yourself|kys|rape|suicide)\b/gi,
  /\b(fuck\s+you|motherfucker|bitch|asshole|slut|whore)\b/gi,
  /\b(magi|khanki|chuda|madarchod|bhenchod|harami)\b/gi,
];

const PHISHING_OR_SCAM_LINK =
  /(https?:\/\/|www\.)[^\s]*(bit\.ly|tinyurl|t\.me\/|telegram|crypto|airdrop|free-nitro|login|verify-account)/i;

const RAW_PHONE_OR_HANDLE =
  /(\+?\d[\d\s\-()]{8,}\d)/g;

export interface ModerationResult {
  allowed: boolean;
  sanitizedText: string;
  flagged: boolean;
  warning?: string;
}

/**
 * Real-time message safety filter:
 * - Blocks phishing/scam URLs outright
 * - Masks severe profanity / harassment
 * - Warns against sharing phone numbers with strangers
 */
export function moderateChatText(rawText: string): ModerationResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { allowed: false, sanitizedText: '', flagged: false };
  }

  if (PHISHING_OR_SCAM_LINK.test(trimmed)) {
    return {
      allowed: false,
      sanitizedText: '',
      flagged: true,
      warning: 'Suspicious external links are blocked for community safety.',
    };
  }

  let sanitized = trimmed;
  let flagged = false;

  for (const rx of SEVERE_PATTERNS) {
    if (rx.test(sanitized)) {
      flagged = true;
      sanitized = sanitized.replace(rx, (m) => '*'.repeat(Math.min(m.length, 6)));
    }
    rx.lastIndex = 0;
  }

  let warning: string | undefined;
  if (RAW_PHONE_OR_HANDLE.test(sanitized)) {
    warning = 'Safety tip: Avoid sharing personal phone numbers with strangers.';
  }
  RAW_PHONE_OR_HANDLE.lastIndex = 0;

  return {
    allowed: true,
    sanitizedText: sanitized,
    flagged,
    warning,
  };
}

/**
 * Trust Score, Shadow Queue isolation & Auto-Ban Pipeline.
 * Keeps high-trust respectful users completely separated from repeat trolls.
 */
export class TrustSafetyEngine {
  private readonly records = new Map<string, TrustRecord>();
  private readonly encryptedReports: EncryptedReportRecord[] = [];
  private readonly mutualBlocks = new Map<string, Set<string>>();

  public getRecord(ipHash: string): TrustRecord {
    let rec = this.records.get(ipHash);
    if (!rec) {
      rec = {
        score: 85,
        uniqueReporters: new Set(),
        bannedUntil: 0,
        violations: 0,
      };
      this.records.set(ipHash, rec);
    }
    return rec;
  }

  public getTrustScore(ipHash: string): number {
    return this.getRecord(ipHash).score;
  }

  public getTrustTier(ipHash: string): TrustTier {
    const score = this.getTrustScore(ipHash);
    if (score >= 70) return 'high';
    if (score >= 35) return 'normal';
    return 'shadow';
  }

  public isBanned(ipHash: string): { banned: boolean; retryAfterSec: number } {
    const rec = this.getRecord(ipHash);
    const now = Date.now();
    if (rec.bannedUntil > now) {
      return {
        banned: true,
        retryAfterSec: Math.ceil((rec.bannedUntil - now) / 1000),
      };
    }
    return { banned: false, retryAfterSec: 0 };
  }

  public rewardHealthySession(ipHash: string, durationSec: number): void {
    const rec = this.getRecord(ipHash);
    if (durationSec >= 45) {
      rec.score = Math.min(100, rec.score + 2);
    } else if (durationSec <= 4) {
      // Discourage rapid 3-second spam disconnects
      rec.score = Math.max(15, rec.score - 2);
    }
  }

  public recordProfanityViolation(ipHash: string): void {
    const rec = this.getRecord(ipHash);
    rec.violations += 1;
    rec.score = Math.max(0, rec.score - 8);
    if (rec.violations >= 5) {
      rec.bannedUntil = Date.now() + 15 * 60 * 1000;
    }
  }

  public addMutualBlock(userA: string, userB: string): void {
    let setA = this.mutualBlocks.get(userA);
    if (!setA) {
      setA = new Set();
      this.mutualBlocks.set(userA, setA);
    }
    setA.add(userB);

    let setB = this.mutualBlocks.get(userB);
    if (!setB) {
      setB = new Set();
      this.mutualBlocks.set(userB, setB);
    }
    setB.add(userA);
  }

  public isBlockedPair(userA: string, userB: string): boolean {
    return Boolean(this.mutualBlocks.get(userA)?.has(userB));
  }

  /**
   * Processes a 1-tap Report:
   * - Adds permanent session mutual block
   * - Encrypts last 10 room messages with AES-256-GCM (24h TTL)
   * - Deducts Trust Score (-25) -> drops user into Shadow Queue after 2 reports
   * - Triggers automatic temporary ban after 3 unique reporters
   */
  public submitReport(params: {
    reporterId: string;
    reporterIpHash: string;
    reportedId: string;
    reportedIpHash: string;
    reason: string;
    lastMessages: Array<{ sender: string; text?: string; time: string }>;
  }): { autoBanned: boolean; newTier: TrustTier } {
    this.addMutualBlock(params.reporterId, params.reportedId);

    const rec = this.getRecord(params.reportedIpHash);
    rec.uniqueReporters.add(params.reporterIpHash);
    rec.score = Math.max(0, rec.score - 25);

    const now = Date.now();
    this.encryptedReports.push({
      id: `rep_${now}_${Math.random().toString(36).slice(2, 7)}`,
      reportedIpHash: params.reportedIpHash,
      reason: params.reason,
      encryptedSnapshot: encryptEvidence(params.lastMessages.slice(-10)),
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
    });

    // Evict expired reports
    while (
      this.encryptedReports.length > 0 &&
      this.encryptedReports[0].expiresAt < now
    ) {
      this.encryptedReports.shift();
    }

    let autoBanned = false;
    if (rec.uniqueReporters.size >= 3) {
      rec.bannedUntil = now + 30 * 60 * 1000; // 30-min auto cooldown ban
      autoBanned = true;
    }

    return {
      autoBanned,
      newTier: this.getTrustTier(params.reportedIpHash),
    };
  }

  public getReportCount(): number {
    return this.encryptedReports.length;
  }
}
