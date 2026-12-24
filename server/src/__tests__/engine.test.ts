import { describe, expect, it } from 'vitest';
import {
  computeCompatibilityScore,
  isEligiblePair,
  jaccardInterests,
  type MatchTicket,
} from '../matching/scorer.js';
import { MatchingEngine } from '../matching/matcher.js';
import { SlidingWindowRateLimiter } from '../security/rateLimiter.js';
import { moderateChatText, TrustSafetyEngine } from '../security/moderation.js';
import { hashIdentifier } from '../security/crypto.js';

function makeTicket(overrides: Partial<MatchTicket> = {}): MatchTicket {
  return {
    userId: 'u1',
    ipHash: 'h1',
    mode: 'voice',
    language: 'Global (English)',
    interests: ['Music', 'Travel'],
    trustScore: 90,
    trustTier: 'high',
    joinedAt: 100_000,
    hideIpRelay: true,
    ...overrides,
  };
}

describe('Matching Algorithm & Compatibility Scorer', () => {
  it('computes accurate Jaccard similarity for interest tags', () => {
    expect(jaccardInterests(['Music', 'Travel'], ['music', 'Gaming'])).toBeCloseTo(1 / 3);
    expect(jaccardInterests(['Tech'], ['Tech'])).toBe(1);
    expect(jaccardInterests([], ['Tech'])).toBe(0);
  });

  it('prefers overlapping interests and high trust proximity', () => {
    const seeker = makeTicket({ userId: 'a', interests: ['Music', 'Travel'] });
    const great = makeTicket({ userId: 'b', interests: ['Music', 'Travel'], trustScore: 92 });
    const weak = makeTicket({ userId: 'c', interests: ['Gaming'], trustScore: 45 });

    const scoreGreat = computeCompatibilityScore(seeker, great, 102_000);
    const scoreWeak = computeCompatibilityScore(seeker, weak, 102_000);

    expect(scoreGreat.score).toBeGreaterThan(scoreWeak.score);
    expect(scoreGreat.sharedInterests).toEqual(['Music', 'Travel']);
  });

  it('enforces progressive relaxation while strictly isolating shadow-tier users', () => {
    const seeker = makeTicket({ userId: 'a', interests: ['Music'], language: 'French', joinedAt: 100_000 });
    const diffInterest = makeTicket({ userId: 'b', interests: ['Gaming'], language: 'French', joinedAt: 100_000 });
    const diffLang = makeTicket({ userId: 'c', interests: ['Gaming'], language: 'Japanese', joinedAt: 100_000 });
    const troll = makeTicket({ userId: 'troll', trustScore: 10, trustTier: 'shadow', joinedAt: 100_000 });

    // At 1s: requires interest overlap
    expect(isEligiblePair(seeker, diffInterest, 101_000)).toBe(false);
    // At 4s: relaxes interest requirement, keeps language match
    expect(isEligiblePair(seeker, diffInterest, 104_000)).toBe(true);
    expect(isEligiblePair(seeker, diffLang, 104_000)).toBe(false);
    // At 8s: relaxes to global match
    expect(isEligiblePair(seeker, diffLang, 108_000)).toBe(true);
    // NEVER matches high-trust user with shadow-tier troll even after 60s
    expect(isEligiblePair(seeker, troll, 160_000)).toBe(false);
  });

  it('prevents immediate rematching via Anti-Rematch Ring Buffer', () => {
    const engine = new MatchingEngine();
    const t1 = makeTicket({ userId: 'u1', joinedAt: 100_000 });
    const t2 = makeTicket({ userId: 'u2', joinedAt: 100_000 });

    engine.enqueue(t1);
    engine.enqueue(t2);
    const first = engine.findBestMatch('u1', () => false, 101_000);
    expect(first?.callee.userId).toBe('u2');

    // Immediately re-queueing both right after Next should avoid rematching for < 8s
    engine.enqueue(makeTicket({ userId: 'u1', joinedAt: 102_000 }));
    engine.enqueue(makeTicket({ userId: 'u2', joinedAt: 102_000 }));
    const immediateRematch = engine.findBestMatch('u1', () => false, 103_000);
    expect(immediateRematch).toBeNull();
  });
});

describe('Security, Moderation & Rate Limiting', () => {
  it('blocks phishing links and sanitizes severe profanity', () => {
    const scam = moderateChatText('Claim free prize at https://bit.ly/free-nitro now');
    expect(scam.allowed).toBe(false);

    const toxic = moderateChatText('you are an asshole');
    expect(toxic.allowed).toBe(true);
    expect(toxic.flagged).toBe(true);
    expect(toxic.sanitizedText).not.toContain('asshole');

    const clean = moderateChatText('Hey! Great to meet you from London!');
    expect(clean.allowed).toBe(true);
    expect(clean.flagged).toBe(false);
  });

  it('drops repeatedly reported users to shadow tier and auto-bans after 3 unique reporters', () => {
    const safety = new TrustSafetyEngine();
    const targetIp = hashIdentifier('198.51.100.42');

    safety.submitReport({
      reporterId: 'r1',
      reporterIpHash: hashIdentifier('10.0.0.1'),
      reportedId: 'bad1',
      reportedIpHash: targetIp,
      reason: 'Harassment',
      lastMessages: [],
    });
    expect(safety.getTrustTier(targetIp)).toBe('normal');

    safety.submitReport({
      reporterId: 'r2',
      reporterIpHash: hashIdentifier('10.0.0.2'),
      reportedId: 'bad1',
      reportedIpHash: targetIp,
      reason: 'Abusive audio',
      lastMessages: [],
    });
    expect(safety.getTrustTier(targetIp)).toBe('normal');

    const third = safety.submitReport({
      reporterId: 'r3',
      reporterIpHash: hashIdentifier('10.0.0.3'),
      reportedId: 'bad1',
      reportedIpHash: targetIp,
      reason: 'Spam',
      lastMessages: [],
    });
    expect(third.autoBanned).toBe(true);
    expect(third.newTier).toBe('shadow');
    expect(safety.isBanned(targetIp).banned).toBe(true);
  });

  it('enforces sliding window rate limits cleanly', () => {
    const rl = new SlidingWindowRateLimiter();
    expect(rl.allow('chat:u1', 3, 2000)).toBe(true);
    expect(rl.allow('chat:u1', 3, 2000)).toBe(true);
    expect(rl.allow('chat:u1', 3, 2000)).toBe(true);
    expect(rl.allow('chat:u1', 3, 2000)).toBe(false);
  });
});
