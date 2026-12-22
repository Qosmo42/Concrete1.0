import type { GameId, LudoCornerColor, PieceColorId, PieceColorSpec, AllRules, PlayerConfig } from '../types';

export const PIECE_COLORS: Record<PieceColorId, PieceColorSpec> = {
  ivory: {
    id: 'ivory',
    name: 'Branco',
    main: '#F9F6EE',
    light: '#FFFFFF',
    dark: '#D4CCB9',
    stroke: '#4A4035',
    ring: '#C7BDA7',
    text: '#1F1812',
    isLight: true,
  },
  ebony: {
    id: 'ebony',
    name: 'Preto',
    main: '#24272B',
    light: '#494E56',
    dark: '#0E1012',
    stroke: '#0B0C0E',
    ring: '#5A616B',
    text: '#FAF6ED',
    isLight: false,
  },
  crimson: {
    id: 'crimson',
    name: 'Vermelho',
    main: '#D42E2E',
    light: '#F26464',
    dark: '#8C1717',
    stroke: '#691010',
    ring: '#F68B8B',
    text: '#FFFFFF',
    isLight: false,
  },
  cobalt: {
    id: 'cobalt',
    name: 'Azul',
    main: '#1B65BC',
    light: '#5298EB',
    dark: '#0F3E7A',
    stroke: '#0B2D59',
    ring: '#7FB4F2',
    text: '#FFFFFF',
    isLight: false,
  },
  emerald: {
    id: 'emerald',
    name: 'Verde',
    main: '#1D8A44',
    light: '#4CC274',
    dark: '#10572A',
    stroke: '#0A3E1D',
    ring: '#7AD99A',
    text: '#FFFFFF',
    isLight: false,
  },
  amber: {
    id: 'amber',
    name: 'Amarelo',
    main: '#EBB61E',
    light: '#FCE068',
    dark: '#A87D0A',
    stroke: '#7A5905',
    ring: '#FFF0A6',
    text: '#1F1812',
    isLight: true,
  },
  plum: {
    id: 'plum',
    name: 'Roxo',
    main: '#7B3FA0',
    light: '#AF72D4',
    dark: '#4D2268',
    stroke: '#36154B',
    ring: '#C89CE3',
    text: '#FFFFFF',
    isLight: false,
  },
  walnut: {
    id: 'walnut',
    name: 'Madeira',
    main: '#A96B38',
    light: '#D49A64',
    dark: '#6E401B',
    stroke: '#4D2A0E',
    ring: '#E3B488',
    text: '#FFFFFF',
    isLight: false,
  },
};

export const LUDO_COLORS: LudoCornerColor[] = ['cobalt', 'emerald', 'crimson', 'amber'];

export const GAME_COLOR_OPTIONS: Record<GameId, PieceColorId[]> = {
  chess: ['ivory', 'ebony', 'walnut', 'crimson', 'cobalt', 'plum'],
  checkers: ['ebony', 'crimson', 'ivory', 'cobalt', 'amber', 'emerald'],
  ludo: ['cobalt', 'emerald', 'crimson', 'amber'],
  trilha: ['ivory', 'ebony', 'crimson', 'cobalt', 'emerald', 'amber'],
};

export const DEFAULT_RULES: AllRules = {
  chess: {
    timeControlMinutes: 0,
    flipBoardEachTurn: false,
    showLegalMoves: true,
    allowUndo: true,
  },
  checkers: {
    mandatoryCapture: true,
    majorityRule: true,
    flyingKing: true,
    backwardCapture: true,
    flipBoardEachTurn: false,
    allowUndo: true,
  },
  ludo: {
    exitOnOneOrSix: false,
    extraTurnOnSix: true,
    threeSixesPenalty: true,
    bonusOnCaptureOrHome: true,
    safeStars: true,
    exactFinish: true,
  },
  trilha: {
    twelveMenVariant: false,
    allowFlying: true,
    allowUndo: true,
  },
};

export function createDefaultPlayers(game: GameId, count = 2): PlayerConfig[] {
  if (game === 'chess') {
    return [
      { id: 0, name: 'Jogador 1', color: 'ivory' },
      { id: 1, name: 'Jogador 2', color: 'ebony' },
    ];
  }
  if (game === 'checkers') {
    return [
      { id: 0, name: 'Jogador 1', color: 'ebony' },
      { id: 1, name: 'Jogador 2', color: 'crimson' },
    ];
  }
  if (game === 'trilha') {
    return [
      { id: 0, name: 'Jogador 1', color: 'ivory' },
      { id: 1, name: 'Jogador 2', color: 'ebony' },
    ];
  }
  // Ludo: 2 players default to opposite corners (Azul & Vermelho)
  const ludoDefaults: LudoCornerColor[] =
    count === 2
      ? ['cobalt', 'crimson']
      : count === 3
        ? ['cobalt', 'emerald', 'crimson']
        : ['cobalt', 'emerald', 'crimson', 'amber'];

  return ludoDefaults.map((color, idx) => ({
    id: idx,
    name: `Jogador ${idx + 1}`,
    color,
  }));
}

export const GAME_META: Record<
  GameId,
  {
    title: string;
    subtitle: string;
    playersLabel: string;
    description: string;
  }
> = {
  chess: {
    title: 'Xadrez',
    subtitle: 'Estratégia clássica completa',
    playersLabel: '2 jogadores',
    description: 'Regras oficiais com roque, en passant, promoção, relógio opcional e detecção de xeque-mate.',
  },
  checkers: {
    title: 'Damas',
    subtitle: 'Padrão brasileiro 8×8',
    playersLabel: '2 jogadores',
    description: 'Damas brasileiras com captura obrigatória, lei da maioria, captura para trás e dama voadora.',
  },
  ludo: {
    title: 'Ludo',
    subtitle: 'Corrida até o centro',
    playersLabel: '2 a 4 jogadores',
    description: 'Jogue o dado, saia da base, capture adversários nas casas abertas e leve seus 4 peões ao centro.',
  },
  trilha: {
    title: 'Trilha',
    subtitle: 'Moinho clássico de 9 peças',
    playersLabel: '2 jogadores',
    description: 'Alinhe 3 peças em linha reta para formar uma trilha e remover uma peça do adversário.',
  },
};
