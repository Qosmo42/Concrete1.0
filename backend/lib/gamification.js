/**
 * Sadak Saathi — Single Source of Truth for Gamification & Contractor Scoring
 * Used by both API and UI.
 */

export const XP_REWARDS = {
  FILE_COMPLAINT: 50,
  AI_VERIFIED: 30,
  COMMUNITY_VERIFICATION: 20,
  UPVOTE_POST: 5,
  WRITE_POST: 25,
  COMPLAINT_RESOLVED: 100,
  REPLY_UPVOTED: 10,
};

export const LEVELS = [
  { name: 'Road Scout', minXp: 0, maxXp: 499, color: '#64748b', badge: 'Scout' },
  { name: 'Road Reporter', minXp: 500, maxXp: 1999, color: '#0284c7', badge: 'Reporter' },
  { name: 'Road Guardian', minXp: 2000, maxXp: 4999, color: '#16a34a', badge: 'Guardian' },
  { name: 'Road Inspector', minXp: 5000, maxXp: 14999, color: '#d97706', badge: 'Inspector' },
  { name: 'Road Champion', minXp: 15000, maxXp: Infinity, color: '#9333ea', badge: 'Champion' },
];

export function getLevelForXp(xp = 0) {
  const safeXp = Math.max(0, Number(xp) || 0);
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    if (safeXp >= LEVELS[i].minXp) {
      return LEVELS[i];
    }
  }
  return LEVELS[0];
}

export function getLevelProgress(xp = 0) {
  const safeXp = Math.max(0, Number(xp) || 0);
  const current = getLevelForXp(safeXp);
  const idx = LEVELS.findIndex((l) => l.name === current.name);
  const next = idx < LEVELS.length - 1 ? LEVELS[idx + 1] : null;
  if (!next) {
    return { current, next: null, progressPercent: 100, xpToNext: 0 };
  }
  const span = next.minXp - current.minXp;
  const gained = safeXp - current.minXp;
  const progressPercent = Math.min(100, Math.max(0, Math.round((gained / span) * 100)));
  return {
    current,
    next,
    progressPercent,
    xpToNext: Math.max(0, next.minXp - safeXp),
  };
}

/**
 * Contractor 0–100 Accountability Score:
 * 25% road condition + 15% complaint volume (inverse) + 25% resolution performance +
 * 15% citizen rating + 20% repair completion rate.
 */
export function calculateContractorScore({
  avgRoadHealth = 70,
  openComplaints = 0,
  resolutionRate = 75,
  citizenRating = 4.0, // out of 5
  repairCompletionRate = 80,
}) {
  const roadConditionScore = Math.max(0, Math.min(100, Number(avgRoadHealth) || 0));
  // Inverse complaint volume: 0 open -> 100, 20+ open -> 0
  const complaintVolumeInverse = Math.max(0, Math.min(100, 100 - (Number(openComplaints) || 0) * 5));
  const resolutionScore = Math.max(0, Math.min(100, Number(resolutionRate) || 0));
  const citizenRatingScore = Math.max(0, Math.min(100, (Number(citizenRating) || 0) * 20));
  const completionScore = Math.max(0, Math.min(100, Number(repairCompletionRate) || 0));

  const weighted =
    0.25 * roadConditionScore +
    0.15 * complaintVolumeInverse +
    0.25 * resolutionScore +
    0.15 * citizenRatingScore +
    0.20 * completionScore;

  return Math.round(Math.max(0, Math.min(100, weighted)));
}
