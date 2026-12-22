import {
  CountryEntry,
  JuryVoteRecord,
  LeaderboardRow,
  MatrixCell,
  TeleVoteRecord,
} from './types';

export function computeLeaderboard(
  countries: CountryEntry[],
  juryVotes: JuryVoteRecord[],
  teleVotes: TeleVoteRecord[],
  juryPointsScale: number[]
): {
  leaderboard: LeaderboardRow[];
  winner: LeaderboardRow | null;
  matrix: MatrixCell[];
} {
  const maxJuryScore = juryPointsScale.length > 0 ? Math.max(...juryPointsScale) : 25;

  const juryTotals = new Map<string, number>();
  const teleTotals = new Map<string, number>();
  const juryCounts = new Map<string, number>();
  const teleCounts = new Map<string, number>();
  const topScoreCounts = new Map<string, number>();
  const matrix: MatrixCell[] = [];

  for (const country of countries) {
    juryTotals.set(country.id, 0);
    teleTotals.set(country.id, 0);
    juryCounts.set(country.id, 0);
    teleCounts.set(country.id, 0);
    topScoreCounts.set(country.id, 0);
  }

  for (const vote of juryVotes) {
    for (const alloc of vote.allocations) {
      if (!juryTotals.has(alloc.countryId)) continue;
      juryTotals.set(alloc.countryId, (juryTotals.get(alloc.countryId) || 0) + alloc.points);
      juryCounts.set(alloc.countryId, (juryCounts.get(alloc.countryId) || 0) + 1);
      if (alloc.points === maxJuryScore) {
        topScoreCounts.set(alloc.countryId, (topScoreCounts.get(alloc.countryId) || 0) + 1);
      }
      matrix.push({
        fromCountryId: vote.fromCountryId,
        toCountryId: alloc.countryId,
        points: alloc.points,
      });
    }
  }

  for (const vote of teleVotes) {
    for (const alloc of vote.allocations) {
      if (!teleTotals.has(alloc.countryId)) continue;
      teleTotals.set(alloc.countryId, (teleTotals.get(alloc.countryId) || 0) + alloc.points);
      teleCounts.set(alloc.countryId, (teleCounts.get(alloc.countryId) || 0) + 1);
    }
  }

  const rows: LeaderboardRow[] = countries.map((country) => {
    const juryPoints = juryTotals.get(country.id) || 0;
    const telePoints = teleTotals.get(country.id) || 0;
    return {
      rank: 0,
      country,
      juryPoints,
      telePoints,
      totalPoints: juryPoints + telePoints,
      juryVotesCount: juryCounts.get(country.id) || 0,
      teleVotesCount: teleCounts.get(country.id) || 0,
      topScoreCount: topScoreCounts.get(country.id) || 0,
    };
  });

  rows.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.telePoints !== a.telePoints) return b.telePoints - a.telePoints;
    if (b.topScoreCount !== a.topScoreCount) return b.topScoreCount - a.topScoreCount;
    if (b.juryPoints !== a.juryPoints) return b.juryPoints - a.juryPoints;
    return a.country.runningOrder - b.country.runningOrder;
  });

  rows.forEach((row, index) => {
    row.rank = index + 1;
  });

  const winner = rows.length > 0 && rows[0].totalPoints > 0 ? rows[0] : null;
  return { leaderboard: rows, winner, matrix };
}

export function sumPoints(points: number[]): number {
  return points.reduce((acc, value) => acc + value, 0);
}

export function sanitizeHexColor(value: string, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeSafeUrl(value: string): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/') || trimmed.startsWith('/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}
