export type Language = 'en' | 'uk';

export type ThemePreset = 'christmas' | 'newyear' | 'classic';

export type FontPairing =
  | 'cinzel-jakarta'
  | 'playfair-dm'
  | 'outfit-manrope';

export type TeleDistributionMode = 'fixed' | 'flexible';

export type MemberRole = 'jury' | 'curator';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  mutedText: string;
  buttonBg: string;
  buttonText: string;
  border: string;
}

export interface ContestEffects {
  snowEnabled: boolean;
  lightsEnabled: boolean;
  ornamentsEnabled: boolean;
  glowEnabled: boolean;
}

export interface ContestSettings {
  contestName: string;
  mainTitle: string;
  slogan: string;
  sloganUk: string;
  hostCity: string;
  hostCityUk: string;
  hostCountry: string;
  hostCountryUk: string;
  hostCountryCode: string;
  contestYear: string;
  customLogoUrl: string;
  backgroundImageUrl: string;
  headerNote: string;
  footerText: string;
  themePreset: ThemePreset;
  fontPairing: FontPairing;
  colors: ThemeColors;
  effects: ContestEffects;
  juryOpen: boolean;
  teleOpen: boolean;
  juryDeadline: string;
  teleDeadline: string;
  juryPoints: number[];
  teleTotalPoints: number;
  teleCountryCount: number;
  teleMode: TeleDistributionMode;
  teleFixedDistribution: number[];
  teleRestrictOwnCountry: boolean;
  resultsPublic: boolean;
}

export interface CountryEntry {
  id: string;
  code: string;
  nameEn: string;
  nameUk: string;
  artist: string;
  nickname: string;
  songTitle: string;
  duration: string;
  runningOrder: number;
  performanceInfo: string;
  performanceInfoUk: string;
  curatorId?: string;
  juryUnlocked?: boolean;
  imageUrl?: string;
}

export interface MemberAccount {
  id: string;
  role: MemberRole;
  fullName: string;
  username: string;
  nickname: string;
  passwordHash: string;
  assignedCountryIds: string[];
  assignedJuryIds: string[];
  active: boolean;
  notes: string;
  createdAt: string;
}

export type PublicMemberSummary = Omit<MemberAccount, 'passwordHash'>;

export interface VoteAllocation {
  countryId: string;
  points: number;
}

export interface JuryVoteRecord {
  id: string;
  fromCountryId: string;
  memberId: string;
  voterUsername: string;
  voterNickname: string;
  allocations: VoteAllocation[];
  submittedAt: string;
  updatedAt?: string;
}

export interface TeleVoteRecord {
  id: string;
  code: string;
  homeCountryId?: string;
  voterLabel?: string;
  allocations: VoteAllocation[];
  submittedAt: string;
}

export interface VotingCodeRecord {
  code: string;
  label: string;
  homeCountryId?: string;
  used: boolean;
  usedAt?: string;
  createdAt: string;
  revoked?: boolean;
}

export interface LeaderboardRow {
  rank: number;
  country: CountryEntry;
  juryPoints: number;
  telePoints: number;
  totalPoints: number;
  juryVotesCount: number;
  teleVotesCount: number;
  topScoreCount: number;
}

export interface MatrixCell {
  fromCountryId: string;
  toCountryId: string;
  points: number;
}

export interface ArchiveEntry {
  id: string;
  title: string;
  contestName: string;
  contestYear: string;
  hostCity: string;
  hostCountry: string;
  archivedAt: string;
  winnerCountryId: string;
  winnerNameEn: string;
  winnerNameUk: string;
  winnerCode: string;
  winnerArtist: string;
  winnerSong: string;
  winnerTotalPoints: number;
  standings: Array<{
    rank: number;
    countryId: string;
    code: string;
    nameEn: string;
    nameUk: string;
    artist: string;
    songTitle: string;
    juryPoints: number;
    telePoints: number;
    totalPoints: number;
  }>;
  juryBallotsCount: number;
  teleBallotsCount: number;
}

export interface CountryStatistics {
  country: CountryEntry;
  totalVotesReceived: number;
  juryVotesReceived: number;
  teleVotesReceived: number;
  juryPoints: number;
  telePoints: number;
  totalPoints: number;
  averagePointsPerVote: number;
  voters: Array<{
    type: 'jury' | 'televoting';
    voterName: string;
    voterNickname: string;
    source: string;
    points: number;
    submittedAt: string;
  }>;
}

export interface HistoryLogEntry {
  id: string;
  type: 'jury' | 'televoting';
  voterUsername: string;
  voterNickname: string;
  fromSource: string;
  toCountryId: string;
  toCountryCode: string;
  toCountryNameEn: string;
  toCountryNameUk: string;
  points: number;
  submittedAt: string;
}

export interface PublicStatePayload {
  settings: ContestSettings;
  countries: CountryEntry[];
  leaderboard: LeaderboardRow[];
  winner: LeaderboardRow | null;
  matrix: MatrixCell[];
  submittedJuryCountryIds: string[];
  stats: {
    totalCountries: number;
    juryBallotsSubmitted: number;
    teleBallotsSubmitted: number;
    totalPointsAwarded: number;
  };
  archives: ArchiveEntry[];
  setupRequired: boolean;
  serverTime: string;
}

export interface AuthSession {
  token: string;
  role: 'admin' | 'jury' | 'curator';
  userId: string;
  username: string;
  nickname: string;
  fullName: string;
  assignedCountryIds: string[];
}

export interface AdminOverviewPayload {
  members: PublicMemberSummary[];
  codes: VotingCodeRecord[];
  juryVotes: JuryVoteRecord[];
  teleVotes: TeleVoteRecord[];
  statistics: CountryStatistics[];
  history: HistoryLogEntry[];
  countryAssignments: Array<{
    countryId: string;
    code: string;
    nameEn: string;
    nameUk: string;
    curator: PublicMemberSummary | null;
    juryMembers: PublicMemberSummary[];
    submitted: boolean;
    unlocked: boolean;
    submittedAt?: string;
    submittedBy?: string;
  }>;
  curatorSummaries: Array<{
    curator: PublicMemberSummary;
    assignedCountries: CountryEntry[];
    assignedJuryMembers: PublicMemberSummary[];
    submittedCount: number;
    totalCountries: number;
    submittedVotes: JuryVoteRecord[];
  }>;
}

export type NotificationKind =
  | 'success'
  | 'error'
  | 'database'
  | 'voting'
  | 'validation'
  | 'info';

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  hint?: string;
}
