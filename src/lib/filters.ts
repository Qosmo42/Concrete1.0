import type { Card, SrsState } from '../types';
import { isDue } from './sm2';

export type Group = 'all' | 'transfers' | 'freshmen' | 'deepcut' | 'games' | 'staff' | 'custom';
export const GROUPS: { key: Group; label: string }[] = [
  { key: 'all', label: 'Everything' }, { key: 'transfers', label: 'Transfers' }, { key: 'freshmen', label: 'Freshmen' },
  { key: 'deepcut', label: 'Media / Deep Cuts' }, { key: 'games', label: 'Games' }, { key: 'staff', label: 'Coaches' }, { key: 'custom', label: 'Custom cards' },
];

export interface CardFilter {
  categories: string[];
  playerIds: string[];
  group: Group;
  dueOnly: boolean;
  includeUnverified: boolean;
}
export const emptyFilter = (): CardFilter => ({ categories: [], playerIds: [], group: 'all', dueOnly: false, includeUnverified: true });

export function applyFilter(cards: Card[], f: CardFilter, srs: Record<string, SrsState>): Card[] {
  return cards.filter((c) => {
    if (f.categories.length && !f.categories.includes(c.category)) return false;
    if (f.playerIds.length && (!c.playerId || !f.playerIds.includes(c.playerId))) return false;
    if (!f.includeUnverified && c.needsVerification) return false;
    if (f.dueOnly && !isDue(srs[c.id])) return false;
    switch (f.group) {
      case 'transfers': return c.tags.includes('transfer');
      case 'freshmen': return c.tags.includes('freshman');
      case 'deepcut': return c.tags.includes('deepcut');
      case 'games': return c.category === 'games';
      case 'staff': return c.category === 'staff';
      case 'custom': return c.kind === 'custom';
      default: return true;
    }
  });
}
