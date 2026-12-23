export type DivisionId = 'P2-B' | 'P4-D';

export type MatchResult = 'V' | 'N' | 'D';

export interface SplitStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface RecentMatch {
  date: string;
  opponent: string;
  score: string;
  venue: 'Dom' | 'Ext';
  result: MatchResult;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  code: string;
  division: DivisionId;
  municipality: string;
  stadium: string;
  primaryColor: string;
  secondaryColor: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  failedToScore: number;
  form: MatchResult[]; // Most recent last (5 matches)
  recentMatches?: RecentMatch[];
  home: SplitStats;
  away: SplitStats;
  logoDataUrl?: string;
  isCustom?: boolean;
}

export interface DivisionMeta {
  id: DivisionId;
  label: string;
  shortLabel: string;
  tierLevel: number; // 2 for P2, 4 for P4
  province: string;
  season: string;
  note?: string;
}

export interface DerivedTeamMetrics {
  points: number;
  goalDiff: number;
  rank: number;
  totalInDivision: number;
  ppg: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
  goalsForPerGame: number;
  goalsAgainstPerGame: number;
  goalDiffPerGame: number;
  cleanSheetRate: number;
  scoringRate: number;
  homePpg: number;
  awayPpg: number;
  homeGoalsForPerGame: number;
  awayGoalsForPerGame: number;
  formPoints: number;
  formMaxPoints: number;
  formRate: number;
  rawPowerIndex: number;
  adjustedPowerIndex: number;
}

export interface RadarAxisPoint {
  key: string;
  label: string;
  teamAScore: number; // 0..100
  teamBScore: number; // 0..100
  teamADisplay: string;
  teamBDisplay: string;
}

export type VenueMode = 'homeA' | 'neutral' | 'homeB';

export interface SimulationConfig {
  venue: VenueMode;
  tierGapPercent: number; // % strength bonus per 2-division gap (P2 vs P4), default 28
  formWeightPercent: number; // 0..30
}

export interface ScoreProbability {
  goalsA: number;
  goalsB: number;
  probability: number;
}

export interface PoissonPrediction {
  expectedGoalsA: number;
  expectedGoalsB: number;
  winProbA: number;
  drawProb: number;
  winProbB: number;
  over25Prob: number;
  bttsProb: number;
  matrix: number[][]; // 6x6 [goalsA][goalsB]
  topScores: ScoreProbability[];
  tierAdjustmentNote: string;
}

export interface MonteCarloSummary {
  iterations: number;
  winsA: number;
  draws: number;
  winsB: number;
  avgGoalsA: number;
  avgGoalsB: number;
  mostFrequentScore: { goalsA: number; goalsB: number; count: number };
}

export interface SavedComparison {
  id: string;
  teamAId: string;
  teamBId: string;
  note: string;
  adjustedMode: boolean;
  createdAt: string;
}

export interface PresetMatchup {
  id: string;
  title: string;
  subtitle: string;
  teamAId: string;
  teamBId: string;
}

export type AppView = 'duel' | 'infographic' | 'simulator' | 'standings' | 'editor';
