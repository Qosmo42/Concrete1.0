import {
  computeCompatibilityScore,
  isEligiblePair,
  type MatchTicket,
} from './scorer.js';

/**
 * Production Redis Atomic Lua Script for multi-node horizontal scaling:
 * Atomically checks and pops a compatible candidate from a ZSET bucket so
 * two signaling servers can never double-match the same user.
 */
export const REDIS_ATOMIC_MATCH_LUA = `
local queueKey = KEYS[1]
local seekerId = ARGV[1]
local candidates = redis.call('ZRANGE', queueKey, 0, 24)
for _, candId in ipairs(candidates) do
  if candId ~= seekerId then
    local removed = redis.call('ZREM', queueKey, candId)
    if removed == 1 then
      redis.call('ZREM', queueKey, seekerId)
      return candId
    end
  end
end
return nil
`;

export interface MatchPairResult {
  caller: MatchTicket;
  callee: MatchTicket;
  sharedInterests: string[];
  score: number;
}

/**
 * Bucketed Atomic Matching Engine:
 * - Partitions waiting users by `mode:trustTier` (O(1) bucket lookup)
 * - Evaluates top K oldest candidates in bucket via multi-factor Compatibility Score
 * - Enforces Anti-Rematch Ring Buffer (last 15 partners for 30 min)
 * - Enforces Mutual Block isolation (reported/blocked pairs can never rematch)
 * - Runs progressive relaxation sweep for waiting users automatically
 */
export class MatchingEngine {
  private readonly tickets = new Map<string, MatchTicket>();
  private readonly buckets = new Map<string, Set<string>>();
  private readonly recentPartners = new Map<
    string,
    Array<{ partnerId: string; expiresAt: number }>
  >();

  private bucketKey(mode: 'voice' | 'chat', tier: string): string {
    return `${mode}:${tier}`;
  }

  public enqueue(ticket: MatchTicket): void {
    this.remove(ticket.userId);
    this.tickets.set(ticket.userId, ticket);
    const key = this.bucketKey(ticket.mode, ticket.trustTier);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = new Set();
      this.buckets.set(key, bucket);
    }
    bucket.add(ticket.userId);
  }

  public remove(userId: string): boolean {
    const existing = this.tickets.get(userId);
    if (!existing) return false;
    this.tickets.delete(userId);
    const key = this.bucketKey(existing.mode, existing.trustTier);
    this.buckets.get(key)?.delete(userId);
    return true;
  }

  public rememberPair(userA: string, userB: string, ttlMs = 30 * 60 * 1000): void {
    const expiresAt = Date.now() + ttlMs;
    for (const [owner, other] of [
      [userA, userB],
      [userB, userA],
    ] as const) {
      const list = (this.recentPartners.get(owner) || []).filter(
        (r) => r.expiresAt > Date.now() && r.partnerId !== other
      );
      list.push({ partnerId: other, expiresAt });
      // Keep last 15 recent partners
      if (list.length > 15) list.splice(0, list.length - 15);
      this.recentPartners.set(owner, list);
    }
  }

  public wasRecentPartner(userA: string, userB: string, now = Date.now()): boolean {
    const list = this.recentPartners.get(userA);
    if (!list) return false;
    return list.some((r) => r.partnerId === userB && r.expiresAt > now);
  }

  /**
   * Attempts an immediate atomic match for `seeker`.
   * Evaluates same-tier bucket first (and normal <-> high cross-match after 5s wait,
   * while NEVER mixing shadow-tier trolls with clean users).
   */
  public findBestMatch(
    seekerId: string,
    isBlockedPair: (a: string, b: string) => boolean,
    now = Date.now()
  ): MatchPairResult | null {
    const seeker = this.tickets.get(seekerId);
    if (!seeker) return null;

    const searchTiers: string[] =
      seeker.trustTier === 'shadow'
        ? ['shadow']
        : seeker.trustTier === 'high'
          ? ['high', 'normal']
          : ['normal', 'high'];

    let bestCandidate: MatchTicket | null = null;
    let bestScore = -1;
    let bestShared: string[] = [];

    for (const tier of searchTiers) {
      const bucket = this.buckets.get(this.bucketKey(seeker.mode, tier));
      if (!bucket || bucket.size === 0) continue;

      let scanned = 0;
      for (const candidateId of bucket) {
        if (scanned >= 40) break; // Bounded O(1) scan window for 100k+ scale
        scanned += 1;
        if (candidateId === seekerId) continue;

        const candidate = this.tickets.get(candidateId);
        if (!candidate) continue;
        if (isBlockedPair(seekerId, candidateId)) continue;
        if (!isEligiblePair(seeker, candidate, now)) continue;

        const { score: rawScore, sharedInterests } = computeCompatibilityScore(
          seeker,
          candidate,
          now
        );

        // Penalize recent partners heavily so Next avoids repeat matches
        const isRecent = this.wasRecentPartner(seekerId, candidateId, now);
        const waitSec = (now - seeker.joinedAt) / 1000;
        if (isRecent && waitSec < 8) continue;

        const adjustedScore = isRecent ? rawScore - 0.85 : rawScore;
        if (adjustedScore > bestScore) {
          bestScore = adjustedScore;
          bestCandidate = candidate;
          bestShared = sharedInterests;
        }
      }
    }

    if (!bestCandidate) return null;

    // Atomic pop both users from queues
    this.remove(seeker.userId);
    this.remove(bestCandidate.userId);
    this.rememberPair(seeker.userId, bestCandidate.userId);

    return {
      caller: seeker,
      callee: bestCandidate,
      sharedInterests: bestShared,
      score: Number(bestScore.toFixed(3)),
    };
  }

  /**
   * Periodic progressive-relaxation sweep for users already waiting in queue.
   */
  public sweepMatches(
    isBlockedPair: (a: string, b: string) => boolean,
    now = Date.now()
  ): MatchPairResult[] {
    const matched: MatchPairResult[] = [];
    const waitingIds = Array.from(this.tickets.keys());
    for (const userId of waitingIds) {
      if (!this.tickets.has(userId)) continue;
      const pair = this.findBestMatch(userId, isBlockedPair, now);
      if (pair) matched.push(pair);
    }
    return matched;
  }

  public getQueueDepth(): number {
    return this.tickets.size;
  }
}
