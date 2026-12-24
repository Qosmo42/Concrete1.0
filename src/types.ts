// ───────────────────────────────────────────────────────────────
// Core schema for the K-Ville Tenting Trainer.
// Every leaf fact is a `Fact` so it can carry verification state.
// ───────────────────────────────────────────────────────────────

export type FactValue = string | number | boolean | string[] | null;

export interface Fact<T extends FactValue = FactValue> {
  value: T | null;
  /** true = unconfirmed or missing — shows up in "Fill Missing Info". */
  needsVerification?: boolean;
  source?: string;
  note?: string;
}

/** 1. Basic Information */
export interface BasicInfo {
  jersey: Fact<number>; fullName: Fact<string>; nickname: Fact; position: Fact<string>;
  classYear: Fact<string>; height: Fact<string>; weight: Fact<number>; dob: Fact<string>;
  hometown: Fact<string>; major: Fact<string>; housing: Fact<string>;
  pronunciation: Fact<string>; wingspan: Fact<string>;
}
/** 2. Family and Background */
export interface FamilyBackground {
  parents: Fact; siblings: Fact; athleticTies: Fact; languages: Fact; culturalBackground: Fact;
}
/** 3. High School Career */
export interface HighSchoolCareer { schools: Fact; championships: Fact; coaches: Fact; honors: Fact; }
/** 4. Recruitment */
export interface Recruitment {
  recruitClass: Fact; stars: Fact; rsciRank: Fact; rank247: Fact; espnRank: Fact;
  commitDate: Fact; finalists: Fact; recruiter: Fact;
}
/** 5. Pre-Duke Basketball Career */
export interface PreDukeCareer {
  previousColleges: Fact; previousStats: Fact; previousAwards: Fact; proClub: Fact; aau: Fact; nationalTeam: Fact;
}
/** 6. Current Role at Duke */
export interface CurrentRole { status: Fact; offensiveRole: Fact; defensiveRole: Fact; captain: Fact; starts: Fact; }
/** 7. Season Statistics */
export interface SeasonStats {
  gp: Fact<number>; mpg: Fact<number>; ppg: Fact<number>; rpg: Fact<number>; apg: Fact<number>;
  spg: Fact<number>; bpg: Fact<number>; topg: Fact<number>; fgPct: Fact<number>; threePct: Fact<number>;
  ftPct: Fact<number>; astTo: Fact<number>; fgMadeAtt: Fact<string>; threeMadeAtt: Fact<string>; ftMadeAtt: Fact<string>;
}
/** 8. Game-by-Game (lines live in games.json → boxScore; this holds notes) */
export interface GameLogNotes { notableGames: Fact; }
/** 9. Career and Season Highs — values like "28 vs Coastal Carolina (Nov 5, 2026)" */
export interface Highs { points: Fact; rebounds: Fact; assists: Fact; blocks: Fact; steals: Fact; threes: Fact; minutes: Fact; }
/** 10. Milestones and Firsts */
export interface Milestones { firstStart: Fact; firstPoints: Fact; firstDoubleDouble: Fact; careerPoints1000: Fact; other: Fact; }
/** 11. Awards and Recognition */
export interface Awards { accWeekly: Fact; watchLists: Fact; allAcc: Fact; other: Fact; }
/** 12. Availability */
export interface Availability { status: Fact; injuryHistory: Fact; gamesMissed: Fact; redshirt: Fact; }
/** 13. Brotherhood Podcast */
export interface Podcast { appearances: Fact; cohosts: Fact; stories: Fact; quotes: Fact; insideJokes: Fact; }
/** 14. Duke Blue Planet */
export interface BluePlanet { features: Fact; micdUp: Fact; offCourt: Fact; }
/** 15. Social Media */
export interface SocialMedia { instagram: Fact; x: Fact; tiktok: Fact; viralPosts: Fact; bio: Fact; }
/** 16. NIL and Endorsements */
export interface Nil { deals: Fact; apparel: Fact; campaigns: Fact; }
/** 17. Personal Preferences */
export interface Preferences {
  food: Fact; music: Fact; movieTv: Fact; nbaPlayer: Fact; nbaTeam: Fact; pregameRitual: Fact; hiddenTalent: Fact; cameronMoment: Fact;
}
/** 18. Interviews and Media */
export interface Interviews { pressQuotes: Fact; mediaDay: Fact; features: Fact; }

export interface PlayerCategories {
  basic: BasicInfo; family: FamilyBackground; highSchool: HighSchoolCareer; recruitment: Recruitment;
  preDuke: PreDukeCareer; role: CurrentRole; seasonStats: SeasonStats; gameLog: GameLogNotes; highs: Highs;
  milestones: Milestones; awards: Awards; availability: Availability; podcast: Podcast; bluePlanet: BluePlanet;
  social: SocialMedia; nil: Nil; preferences: Preferences; interviews: Interviews;
}
export type CategoryKey = keyof PlayerCategories;

export interface Player {
  id: string;
  name: string;
  /** Alternate spellings accepted by fuzzy matching (last name, nickname…) */
  aliases: string[];
  transfer: boolean;
  freshman: boolean;
  categories: PlayerCategories;
}

export interface StaffMember {
  id: string; name: string; role: string; aliases: string[];
  facts: Record<string, Fact>;
}

export interface BoxLine {
  playerId: string; min?: number; pts: number; reb: number; ast: number; stl?: number; blk?: number; to?: number;
  fg?: string; three?: string; ft?: string; started?: boolean;
}

/** Team & Game Log schema */
export interface Game {
  id: string;
  date: string; // ISO yyyy-mm-dd
  opponent: string;
  opponentRank: number | null;
  type: 'event' | 'scrimmage' | 'exhibition' | 'regular';
  location: 'home' | 'away' | 'neutral';
  arena: string;
  city: string;
  event: string | null;
  result: 'W' | 'L' | null;
  dukeScore: number | null;
  oppScore: number | null;
  halftime: string | null;
  leaders: { points: string; rebounds: string; assists: string } | null;
  recordAfter: string | null;
  tv: string | null;
  attendance: number | null;
  notes: string[];
  boxScore: BoxLine[];
  source: string | null;
  /** Field names that still need to be confirmed. */
  unverified: string[];
  /** ESPN event id (set by the auto-updater). */
  espnId?: string;
  /** Duke's AP rank entering the game. */
  dukeRank?: number | null;
}

export interface MediaEntry {
  id: string; title: string; date?: string; playerIds?: string[]; hosts?: string[];
  /** "Question || Answer" strings, each becomes a flashcard. Plain strings are shown as notes. */
  facts?: string[]; url?: string; needsVerification?: boolean;
}
export interface MediaData {
  podcastEpisodes: MediaEntry[]; bluePlanetVideos: MediaEntry[]; quotes: MediaEntry[];
  socialPosts: MediaEntry[]; articles: MediaEntry[]; _howTo?: string;
}

export interface CustomQuestion {
  id: string; category: string; prompt: string; answer: string; tags?: string[]; playerId?: string;
}
export interface QuestionBank { custom: CustomQuestion[]; generated: Card[]; generatedAt?: string; }

export interface Dataset {
  players: Player[]; staff: StaffMember[]; games: Game[]; media: MediaData; questions: QuestionBank;
}

// ── Cards & quizzes ───────────────────────────────────────────

export type CardKind = 'fact' | 'reverse' | 'stat' | 'game' | 'staff' | 'media' | 'custom';

export interface Card {
  id: string;
  kind: CardKind;
  /** One of the 18 player category keys, or 'games' | 'staff' | 'team' | 'media'. */
  category: string;
  prompt: string;
  answer: string;
  /** Extra context shown on the back of the card (not graded). */
  detail?: string;
  /** Extra accepted answers for fuzzy matching. */
  accept?: string[];
  playerId?: string;
  gameId?: string;
  /** e.g. 'basic.hometown' — used to pull MC distractors from the same field. */
  field?: string;
  /** Pre-computed distractors (MC). */
  distractors?: string[];
  tags: string[];
  needsVerification?: boolean;
}

export interface SrsState { ef: number; interval: number; reps: number; due: number; lapses: number; last?: number; lastQ?: number; }

export type QuestionType = 'mc' | 'fill' | 'compare' | 'match';
export interface QuizQuestion {
  id: string; type: QuestionType; category: string; prompt: string;
  answer: string; accept?: string[]; choices?: string[];
  pairs?: { left: string; right: string }[];
  cardId?: string; playerId?: string;
}
export interface QuizResult {
  at: number; mode: string; total: number; correct: number;
  byCategory: Record<string, { total: number; correct: number }>;
  missed: { prompt: string; answer: string; given: string; category: string }[];
}
