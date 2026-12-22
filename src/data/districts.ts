import { DistrictId, DistrictInfo } from '../types/game';

export const DISTRICTS: Record<DistrictId, DistrictInfo> = {
  brick_quarter: {
    id: 'brick_quarter',
    minLevel: 1,
    maxLevel: 5,
    kindLabel: 'Residential',
    name: 'Old Brick Quarter',
    tagline: 'Sunlit brownstones, corner markets & neighborhood storefronts',
    accentHex: '#f59e0b',
  },
  harborfront: {
    id: 'harborfront',
    minLevel: 6,
    maxLevel: 12,
    kindLabel: 'Shops & docks',
    name: 'Harborfront Boardwalk',
    tagline: 'Timber piers, shipping containers & coastal bay docks',
    accentHex: '#0ea5e9',
  },
  midtown: {
    id: 'midtown',
    minLevel: 15,
    maxLevel: 22,
    kindLabel: 'Financial',
    name: 'Midtown Financial Core',
    tagline: 'Glass curtain-wall skyscrapers, skybridges & corporate plazas',
    accentHex: '#6366f1',
  },
  meridian_green: {
    id: 'meridian_green',
    minLevel: 3,
    maxLevel: 8,
    kindLabel: 'Park',
    name: 'Meridian Green',
    tagline: 'Reflecting pond, stone fountain rotunda & city park terraces',
    accentHex: '#10b981',
  },
  rail_yard: {
    id: 'rail_yard',
    minLevel: 10,
    maxLevel: 16,
    kindLabel: 'Industrial',
    name: 'Industrial Rail Yard',
    tagline: 'Elevated transit arches, steel depots & Syndicate power gates',
    accentHex: '#ef4444',
  },
  velvet_row: {
    id: 'velvet_row',
    minLevel: 20,
    maxLevel: 30,
    kindLabel: 'Mafia',
    name: 'The Velvet Row',
    tagline: 'Neon clubs, casinos & the families who run them',
    accentHex: '#ec4899',
  },
};

export function getDistrictAt(x: number, z: number): DistrictInfo {
  if (z > 40) return DISTRICTS.harborfront;
  if (x < -96 && z < 0) return DISTRICTS.velvet_row;
  if (z < -26 && x > -40 && x < 42) return DISTRICTS.meridian_green;
  if (x > 26) return DISTRICTS.rail_yard;
  if (x < -12 && z > -2) return DISTRICTS.brick_quarter;
  return DISTRICTS.midtown;
}
