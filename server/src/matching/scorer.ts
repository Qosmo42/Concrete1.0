import type { TrustTier } from '../security/moderation.js';

export interface MatchTicket {
  userId: string;
  ipHash: string;
  mode: 'voice' | 'chat';
  language: string;
  interests: string[];
  trustScore: number;
  trustTier: TrustTier;
  joinedAt: number;
  hideIpRelay: boolean;
}

/**
 * Computes Jaccard similarity between two interest tag sets in [0, 1].
 */
export function jaccardInterests(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a.map((t) => t.toLowerCase()));
  const setB = new Set(b.map((t) => t.toLowerCase()));
  let intersection = 0;
  for (const tag of setA) {
    if (setB.has(tag)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Multi-Factor Production Compatibility Score:
 *   Score(u, v) = 0.50 * Jaccard(I_u, I_v)
 *               + 0.25 * (1 - |T_u - T_v| / 100)
 *               + 0.25 * min(WaitSec(v) / 10, 1)
 *               + LanguageBonus (0.35 if exact match or Global)
 */
export function computeCompatibilityScore(
  seeker: MatchTicket,
  candidate: MatchTicket,
  now = Date.now()
): { score: number; sharedInterests: string[] } {
  const interestScore = jaccardInterests(seeker.interests, candidate.interests);
  const trustProximity = 1 - Math.abs(seeker.trustScore - candidate.trustScore) / 100;
  const waitSec = Math.max(0, (now - candidate.joinedAt) / 1000);
  const waitBoost = Math.min(waitSec / 10, 1);

  const sameLang =
    seeker.language.toLowerCase() === candidate.language.toLowerCase() ||
    seeker.language.startsWith('Global') ||
    candidate.language.startsWith('Global');
  const langBonus = sameLang ? 0.35 : 0;

  const setA = new Set(seeker.interests.map((t) => t.toLowerCase()));
  const sharedInterests = candidate.interests.filter((t) =>
    setA.has(t.toLowerCase())
  );

  const score =
    0.5 * interestScore +
    0.25 * trustProximity +
    0.25 * waitBoost +
    langBonus;

  return { score, sharedInterests };
}

/**
 * Progressive Relaxation Eligibility:
 * - 0..3s: Prefer exact interest overlap + language match (if user chose tags)
 * - 3..7s: Language match (any interest)
 * - 7s+:   Global fallback within same TrustTier
 *
 * CRITICAL SAFETY INVARIANT:
 * Shadow-tier trolls are NEVER matched with high-trust users regardless of wait time.
 */
export function isEligiblePair(
  seeker: MatchTicket,
  candidate: MatchTicket,
  now = Date.now()
): boolean {
  if (seeker.userId === candidate.userId) return false;
  if (seeker.mode !== candidate.mode) return false;

  // Strict Shadow Queue isolation
  if (
    (seeker.trustTier === 'shadow' && candidate.trustTier !== 'shadow') ||
    (candidate.trustTier === 'shadow' && seeker.trustTier !== 'shadow')
  ) {
    return false;
  }

  const maxWaitSec = Math.max(
    (now - seeker.joinedAt) / 1000,
    (now - candidate.joinedAt) / 1000
  );

  const sameLang =
    seeker.language.toLowerCase() === candidate.language.toLowerCase() ||
    seeker.language.startsWith('Global') ||
    candidate.language.startsWith('Global');

  if (maxWaitSec < 3) {
    if (!sameLang) return false;
    if (seeker.interests.length > 0 && candidate.interests.length > 0) {
      return jaccardInterests(seeker.interests, candidate.interests) > 0;
    }
    return true;
  }

  if (maxWaitSec < 7) {
    return sameLang;
  }

  // 7s+ global fallback (still respects TrustTier isolation)
  return true;
}
