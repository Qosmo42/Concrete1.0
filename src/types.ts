export type GameId = 'chess' | 'checkers' | 'ludo' | 'trilha';

export type PieceColorId =
  | 'ivory'
  | 'ebony'
  | 'crimson'
  | 'cobalt'
  | 'emerald'
  | 'amber'
  | 'plum'
  | 'walnut';

export type LudoCornerColor = 'cobalt' | 'emerald' | 'crimson' | 'amber';

export interface PieceColorSpec {
  id: PieceColorId;
  name: string;
  main: string;
  light: string;
  dark: string;
  stroke: string;
  ring: string;
  text: string;
  isLight: boolean;
}

export interface PlayerConfig {
  id: number;
  name: string;
  color: PieceColorId;
}

export interface ChessRules {
  timeControlMinutes: 0 | 5 | 10 | 15;
  flipBoardEachTurn: boolean;
  showLegalMoves: boolean;
  allowUndo: boolean;
}

export interface CheckersRules {
  mandatoryCapture: boolean;
  majorityRule: boolean;
  flyingKing: boolean;
  backwardCapture: boolean;
  flipBoardEachTurn: boolean;
  allowUndo: boolean;
}

export interface LudoRules {
  exitOnOneOrSix: boolean;
  extraTurnOnSix: boolean;
  threeSixesPenalty: boolean;
  bonusOnCaptureOrHome: boolean;
  safeStars: boolean;
  exactFinish: boolean;
}

export interface TrilhaRules {
  twelveMenVariant: boolean;
  allowFlying: boolean;
  allowUndo: boolean;
}

export interface AllRules {
  chess: ChessRules;
  checkers: CheckersRules;
  ludo: LudoRules;
  trilha: TrilhaRules;
}

export interface MatchConfig {
  game: GameId;
  players: PlayerConfig[];
  rules: AllRules;
}
