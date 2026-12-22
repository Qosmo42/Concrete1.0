import { ENAMEL_LIVERIES, TOKENS } from '../theme/tokens';
import type { CarLivery } from './types';

export const PLAYER_LIVERIES: CarLivery[] = ENAMEL_LIVERIES.map((l) => ({
  id: l.id,
  name: l.name,
  body: l.body,
  stripe: l.stripe,
  accent: l.accent,
  number: l.number,
}));

export const AI_RIVALS: Array<{ id: string; name: string; skill: number; livery: CarLivery }> = [
  {
    id: 'ai-1',
    name: 'M. KOVACS',
    skill: 0.99,
    livery: {
      id: 'riviera-cobalt',
      name: 'Riviera Cobalt',
      body: TOKENS.cobalt,
      stripe: TOKENS.gold,
      accent: TOKENS.ivory,
      number: '07',
    },
  },
  {
    id: 'ai-2',
    name: 'S. TAKAHASHI',
    skill: 0.94,
    livery: {
      id: 'ceramic-ivory',
      name: 'Ceramic Ivory',
      body: TOKENS.ivory,
      stripe: TOKENS.vermilion,
      accent: TOKENS.cobalt,
      number: '14',
    },
  },
  {
    id: 'ai-3',
    name: 'L. MORETTI',
    skill: 0.90,
    livery: {
      id: 'british-mint',
      name: 'British Racing Mint',
      body: TOKENS.mint,
      stripe: TOKENS.ivory,
      accent: TOKENS.gold,
      number: '22',
    },
  },
];

// Graceful lookup supporting migrated legacy livery IDs from localStorage
export function getLiveryById(id: string): CarLivery {
  const direct = PLAYER_LIVERIES.find((l) => l.id === id);
  if (direct) return direct;
  const legacyMap: Record<string, string> = {
    'signal-red': 'scuderia-vermilion',
    marigold: 'solar-ochre',
    cobalt: 'riviera-cobalt',
    'racing-mint': 'british-mint',
    'cream-works': 'ceramic-ivory',
  };
  const mapped = legacyMap[id];
  return PLAYER_LIVERIES.find((l) => l.id === mapped) ?? PLAYER_LIVERIES[0];
}

export function getRivalLiveries(
  playerLiveryId: string
): Array<{ id: string; name: string; skill: number; livery: CarLivery }> {
  const playerBody = getLiveryById(playerLiveryId).body;
  const fallbackPool: CarLivery[] = [
    {
      id: 'alt-ochre',
      name: 'Solar Ochre',
      body: TOKENS.gold,
      stripe: TOKENS.ink,
      accent: TOKENS.vermilion,
      number: '22',
    },
    {
      id: 'alt-vermilion',
      name: 'Scuderia Vermilion',
      body: TOKENS.vermilion,
      stripe: TOKENS.ivory,
      accent: TOKENS.gold,
      number: '01',
    },
    {
      id: 'alt-cobalt',
      name: 'Riviera Cobalt',
      body: TOKENS.cobalt,
      stripe: TOKENS.gold,
      accent: TOKENS.ivory,
      number: '07',
    },
  ];
  let fbIdx = 0;
  return AI_RIVALS.map((rival) => {
    if (rival.livery.body === playerBody) {
      const replacement = fallbackPool[fbIdx % fallbackPool.length];
      fbIdx++;
      return { ...rival, livery: replacement };
    }
    return rival;
  });
}
