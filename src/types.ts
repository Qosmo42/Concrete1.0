import type { Card } from 'ts-fsrs';

export type PlaceCategory = 'un-member' | 'non-un-country' | 'territory';

export type Continent =
  | 'Africa'
  | 'Asia'
  | 'Europe'
  | 'North America'
  | 'South America'
  | 'Oceania'
  | 'Antarctica';

export interface Place {
  /** Stable unique identifier (ISO 3166-1 alpha-2 or custom code like XK, AZO) */
  id: string;
  /** Display name */
  name: string;
  /** ISO 3166-1 numeric code matching world-atlas TopoJSON id, if available */
  isoNumeric?: string;
  /** Category: UN member state, non-UN country (Vatican, Palestine, Kosovo, Taiwan), or inhabited territory */
  category: PlaceCategory;
  /** Parent sovereign state for territories (e.g. "Denmark", "United States") */
  parent?: string;
  /** Approximate population */
  population: number;
  /** Land/total area in square kilometers */
  areaKm2: number;
  /** Representative [longitude, latitude] coordinate for dot markers & zoom targeting */
  coords: [number, number];
  /** Region / continent grouping */
  continent: Continent;
  /** Show a clickable dot marker even when zoomed out (for microstates & small islands) */
  isMicrostate?: boolean;
  /** Recommended zoom scale factor when focusing on this place */
  focusScale?: number;
  /** Optional alternate match names for TopoJSON lookup */
  topoName?: string;
}

export type QuizMode = 'read-and-tap' | 'name-it';

export type StudyScope = 'fsrs' | 'continent';

export type QuizContinent = Exclude<Continent, 'Antarctica'>;

export type LearningOrder = 'population' | 'area';

export type MasteryStage =
  | 'unseen'
  | 'incorrect'
  | 'fragile'
  | 'sticking'
  | 'strong'
  | 'mastered';

export interface ReviewLogEntry {
  placeId: string;
  timestamp: string;
  mode: QuizMode;
  correct: boolean;
  /** Selected place id (for wrong answer feedback/stats) */
  selectedId?: string;
  /** Rating sent to FSRS: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy */
  rating: 1 | 2 | 3 | 4;
}

export interface StoredCardState {
  card: Card;
  lastCorrect: boolean | null;
  totalReviews: number;
  correctReviews: number;
  lastReviewedAt: string | null;
}

export interface UserSettings {
  dailyNewGoal: number;
  learningOrder: LearningOrder;
  defaultQuizMode: QuizMode;
  showMicrostateDots: boolean;
}

export interface DailyProgress {
  /** YYYY-MM-DD local date key */
  dateKey: string;
  /** Place IDs introduced as "new" today */
  newIntroducedIds: string[];
  /** Count of reviews completed today */
  reviewsCompleted: number;
  /** Correct reviews completed today */
  correctCompleted: number;
}

export interface AppStorageData {
  version: number;
  cards: Record<string, StoredCardState>;
  reviewHistory: ReviewLogEntry[];
  settings: UserSettings;
  daily: DailyProgress;
}

export type ActiveView = 'quiz' | 'dashboard' | 'settings';

export type QuizFeedback =
  | {
      status: 'correct';
      target: Place;
      mode: QuizMode;
      nextDue: Date;
      intervalLabel: string;
    }
  | {
      status: 'wrong';
      target: Place;
      selected: Place;
      mode: QuizMode;
      nextDue: Date;
      intervalLabel: string;
    };
