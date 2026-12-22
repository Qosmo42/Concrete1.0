import { Timestamp } from 'firebase/firestore';

export type AppUserRole = 'participant' | 'jury' | 'curator' | 'admin';

export type ContestStatus = 'upcoming' | 'registration' | 'active' | 'finished';
export type NewsCategory = 'announcement' | 'results' | 'rules' | 'schedule';
export type ComplaintCategory = 'rules' | 'technical' | 'organization' | 'participant' | 'other';
export type ComplaintStatus = 'new' | 'in_review' | 'resolved' | 'rejected';

export interface PersistentContestConfig {
  contestName: string;
  mainTitle: string;
  slogan: string;
  hostCity: string;
  hostCountry: string;
  hostCountryCode: string;
  contestYear: string;
  headerNote: string;
  footerText: string;
  juryOpen: boolean;
  teleOpen: boolean;
  juryDeadline: string;
  teleDeadline: string;
  juryPoints: number[];
  teleTotalPoints: number;
  teleCountryCount: number;
  teleMode: 'fixed' | 'flexible';
  teleFixedDistribution: number[];
  teleRestrictOwnCountry: boolean;
  resultsPublic: boolean;
  seeded: boolean;
  festiveMode: boolean;
  themeSurfaceMode: 'light' | 'dark';
  themePreset: string;
  themeAccent: string;
  themeBg: string;
  themeSurface: string;
  themeInk: string;
  snowEnabled: boolean;
  lightsEnabled: boolean;
  ornamentsEnabled: boolean;
  updatedAt?: Timestamp;
}

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  nickname: string;
  photoURL: string;
  role: AppUserRole;
  assignedCountryIds: string[];
  active: boolean;
  notes: string;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  updatedAt?: Timestamp;
}

export interface FirestoreCountry {
  id: string;
  code: string;
  nameUk: string;
  nameEn: string;
  artist: string;
  nickname: string;
  songTitle: string;
  duration: string;
  runningOrder: number;
  performanceInfoUk: string;
  performanceInfo: string;
  curatorUid: string;
  active: boolean;
  updatedAt?: Timestamp;
}

export interface ContestEdition {
  id: string;
  title: string;
  year: string;
  hostCity: string;
  hostCountry: string;
  hostCountryCode: string;
  description: string;
  status: ContestStatus;
  visibility: 'public' | 'draft';
  startDate: string;
  deadline: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NewsPost {
  id: string;
  title: string;
  body: string;
  category: NewsCategory;
  pinned: boolean;
  published: boolean;
  contestId: string;
  authorId: string;
  authorName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ComplaintItem {
  id: string;
  authorId: string;
  authorName: string;
  category: ComplaintCategory;
  subject: string;
  message: string;
  countryCode: string;
  status: ComplaintStatus;
  adminReply: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatRoom {
  id: string;
  name: string;
  description: string;
  scope: 'public' | 'staff';
  createdBy: string;
  createdAt?: Timestamp;
  lastMessageAt?: Timestamp;
  messageCount: number;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  authorId: string;
  authorName: string;
  authorRole: AppUserRole;
  authorPhoto: string;
  text: string;
  createdAt?: Timestamp;
}

export interface VoteAllocation {
  countryId: string;
  points: number;
}

export interface FirestoreJuryVote {
  fromCountryId: string;
  memberId: string;
  voterName: string;
  allocations: VoteAllocation[];
  locked: boolean;
  submittedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FirestoreVotingCode {
  code: string;
  label: string;
  homeCountryId: string;
  used: boolean;
  revoked: boolean;
  usedBy: string;
  usedAt: string;
  createdAt?: Timestamp;
}

export interface FirestoreTeleVote {
  id: string;
  code: string;
  homeCountryId: string;
  voterId: string;
  voterLabel: string;
  allocations: VoteAllocation[];
  submittedAt?: Timestamp;
}

export interface FirestoreArchive {
  id: string;
  title: string;
  contestName: string;
  contestYear: string;
  hostCity: string;
  hostCountry: string;
  winnerCountryId: string;
  winnerCode: string;
  winnerNameUk: string;
  winnerNameEn: string;
  winnerArtist: string;
  winnerSong: string;
  winnerTotalPoints: number;
  standings: Array<{
    rank: number;
    countryId: string;
    code: string;
    nameUk: string;
    nameEn: string;
    artist: string;
    songTitle: string;
    juryPoints: number;
    telePoints: number;
    totalPoints: number;
  }>;
  juryBallotsCount: number;
  teleBallotsCount: number;
  public: boolean;
  archivedAt?: Timestamp;
}

export interface FirestoreLeaderboardRow {
  rank: number;
  country: FirestoreCountry;
  juryPoints: number;
  telePoints: number;
  totalPoints: number;
  juryVotesCount: number;
  teleVotesCount: number;
  topScoreCount: number;
}

export function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts) return 'щойно';
  try {
    return ts.toDate().toLocaleString('uk-UA', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function computeFirestoreLeaderboard(
  countries: FirestoreCountry[],
  juryVotes: FirestoreJuryVote[],
  teleVotes: FirestoreTeleVote[],
  juryPointsScale: number[]
) {
  const maxJuryScore = juryPointsScale.length > 0 ? Math.max(...juryPointsScale) : 25;
  const juryTotals = new Map<string, number>();
  const teleTotals = new Map<string, number>();
  const juryCounts = new Map<string, number>();
  const teleCounts = new Map<string, number>();
  const topCounts = new Map<string, number>();

  for (const c of countries) {
    juryTotals.set(c.id, 0);
    teleTotals.set(c.id, 0);
    juryCounts.set(c.id, 0);
    teleCounts.set(c.id, 0);
    topCounts.set(c.id, 0);
  }

  for (const v of juryVotes) {
    for (const a of v.allocations) {
      if (!juryTotals.has(a.countryId)) continue;
      juryTotals.set(a.countryId, (juryTotals.get(a.countryId) || 0) + a.points);
      juryCounts.set(a.countryId, (juryCounts.get(a.countryId) || 0) + 1);
      if (a.points === maxJuryScore) {
        topCounts.set(a.countryId, (topCounts.get(a.countryId) || 0) + 1);
      }
    }
  }

  for (const v of teleVotes) {
    for (const a of v.allocations) {
      if (!teleTotals.has(a.countryId)) continue;
      teleTotals.set(a.countryId, (teleTotals.get(a.countryId) || 0) + a.points);
      teleCounts.set(a.countryId, (teleCounts.get(a.countryId) || 0) + 1);
    }
  }

  const rows: FirestoreLeaderboardRow[] = countries.map((country) => {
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
      topScoreCount: topCounts.get(country.id) || 0,
    };
  });

  rows.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.telePoints !== a.telePoints) return b.telePoints - a.telePoints;
    if (b.topScoreCount !== a.topScoreCount) return b.topScoreCount - a.topScoreCount;
    if (b.juryPoints !== a.juryPoints) return b.juryPoints - a.juryPoints;
    return a.country.runningOrder - b.country.runningOrder;
  });

  rows.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  const winner = rows.length > 0 && rows[0].totalPoints > 0 ? rows[0] : null;
  return { leaderboard: rows, winner };
}
