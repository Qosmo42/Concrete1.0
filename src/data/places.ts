import type { DistrictId } from '../types/game';

/**
 * Indoor places. Each room is built far outside the city (x ≥ 1000) so it never
 * shows up outdoors; walking through its street door teleports you in and out.
 * Local coordinates: (0,0) is the room centre, the exit door is on the +z wall.
 */

export type FurnitureKind =
  | 'bed'
  | 'sofa'
  | 'tv'
  | 'counter'
  | 'table'
  | 'chair'
  | 'shelf'
  | 'plant'
  | 'desk'
  | 'rug'
  | 'fridge'
  | 'lab_bench'
  | 'canister'
  | 'register'
  | 'booth'
  | 'locker'
  | 'cell'
  | 'laundry'
  | 'lamp';

export interface Furniture {
  kind: FurnitureKind;
  x: number;
  z: number;
  /** rotation in quarter turns (0..3) */
  rot?: number;
  color?: string;
}

export interface PlaceExtra {
  /** decorative people (not interactive) */
  x: number;
  z: number;
  yaw: number;
  look: 'clerk' | 'patron' | 'officer' | 'scientist';
}

/** Things you can do inside: stand on the blue ring and tap the button. */
export type ServiceKind = 'rest' | 'wardrobe' | 'shop' | 'meal' | 'cases' | 'research' | 'tip';

export interface PlaceService {
  kind: ServiceKind;
  /** where the hero stands (local) */
  x: number;
  z: number;
}

export const SERVICE_LABELS: Record<ServiceKind, string> = {
  rest: 'Sleep',
  wardrobe: 'Wardrobe',
  shop: 'Shop',
  meal: 'Eat · $35',
  cases: 'Case board',
  research: 'Research powers',
  tip: 'Pay the informant',
};

export interface PlaceDef {
  id: string;
  name: string;
  /** label on the phone map */
  short: string;
  district: DistrictId;
  /** street door: where the hero stands outside, facing away from the building */
  door: { x: number; z: number; yaw: number };
  /** a building of its own in the city (for places away from the old core blocks) */
  building?: { w: number; d: number; h: number; color: string; sign: string; signColor: string };
  size: { w: number; d: number; h: number };
  floor: string;
  wall: string;
  trim: string;
  light: string;
  windows: number;
  furniture: Furniture[];
  people?: PlaceExtra[];
  services?: PlaceService[];
}

export const PLACE_ORIGIN_X = 1000;
export const PLACE_SPACING = 80;

export const PLACES: PlaceDef[] = [
  {
    id: 'apartment',
    short: 'Home',
    name: 'Your apartment',
    district: 'brick_quarter',
    door: { x: -38, z: 30.4, yaw: 0 },
    size: { w: 14, d: 11, h: 3.6 },
    floor: '#a1764a',
    wall: '#e9e1d4',
    trim: '#7c5a3a',
    light: '#ffe8c2',
    windows: 2,
    furniture: [
      { kind: 'bed', x: -4.6, z: -3.2 },
      { kind: 'rug', x: 0.5, z: 0.2, color: '#9f1239' },
      { kind: 'sofa', x: 0.5, z: 2.0, rot: 2, color: '#334155' },
      { kind: 'tv', x: 0.5, z: -4.9 },
      { kind: 'table', x: 4.4, z: -1.6 },
      { kind: 'chair', x: 3.4, z: -1.6, rot: 1 },
      { kind: 'counter', x: 5.4, z: -4.6 },
      { kind: 'fridge', x: 6.3, z: -2.6, rot: 3 },
      { kind: 'shelf', x: -6.5, z: 1.4, rot: 1 },
      { kind: 'plant', x: -6.2, z: 4.6 },
      { kind: 'laundry', x: -2.6, z: 1.2 },
      { kind: 'lamp', x: -1.6, z: 2.6 },
    ],
    services: [
      { kind: 'rest', x: -4.6, z: -0.8 },
      { kind: 'wardrobe', x: -5.5, z: 1.4 },
    ],
  },
  {
    id: 'bells_market',
    short: 'Market',
    name: 'Bell’s Corner Market',
    district: 'brick_quarter',
    door: { x: -27, z: 30.4, yaw: 0 },
    size: { w: 12, d: 10, h: 3.8 },
    floor: '#d6d3d1',
    wall: '#fef3c7',
    trim: '#ea580c',
    light: '#fff7e6',
    windows: 2,
    furniture: [
      { kind: 'shelf', x: -3.5, z: -1.5, color: '#ea580c' },
      { kind: 'shelf', x: -3.5, z: 1.2, color: '#ea580c' },
      { kind: 'shelf', x: 0, z: -1.5, color: '#0d9488' },
      { kind: 'shelf', x: 0, z: 1.2, color: '#0d9488' },
      { kind: 'fridge', x: 5.2, z: -3.8 },
      { kind: 'fridge', x: 5.2, z: -2.2 },
      { kind: 'counter', x: 3.8, z: 2.6 },
      { kind: 'register', x: 3.8, z: 2.6 },
      { kind: 'plant', x: -5.2, z: 4 },
    ],
    people: [
      { x: 4.6, z: 2.9, yaw: -Math.PI / 2, look: 'clerk' },
      { x: -1.8, z: -0.2, yaw: 0.6, look: 'patron' },
    ],
    services: [{ kind: 'shop', x: 3.8, z: 1.5 }],
  },
  {
    id: 'genesis_lab',
    short: 'Genesis Lab',
    name: 'Genesis Lab',
    district: 'midtown',
    // its own tower in Midtown, across town from home: the prologue is a real trip
    door: { x: -66, z: -85.4, yaw: Math.PI },
    building: { w: 18, d: 14, h: 26, color: '#e2f3f0', sign: 'GENESIS LABS', signColor: '#10b981' },
    size: { w: 16, d: 12, h: 4.4 },
    floor: '#e2e8f0',
    wall: '#f8fafc',
    trim: '#10b981',
    light: '#e0fff4',
    windows: 0,
    furniture: [
      { kind: 'lab_bench', x: -4.5, z: -3 },
      { kind: 'lab_bench', x: 0, z: -3 },
      { kind: 'lab_bench', x: 4.5, z: -3 },
      { kind: 'canister', x: -6.6, z: -4.8 },
      { kind: 'canister', x: -5.4, z: -4.8 },
      { kind: 'canister', x: 6.6, z: -4.8 },
      { kind: 'desk', x: 5, z: 2.6, rot: 3 },
      { kind: 'locker', x: -7.3, z: 1.6, rot: 1 },
      { kind: 'locker', x: -7.3, z: 2.8, rot: 1 },
      { kind: 'plant', x: 7, z: 5 },
    ],
    people: [{ x: 4.6, z: -1.4, yaw: Math.PI, look: 'scientist' }],
    services: [{ kind: 'research', x: -4.5, z: -1.7 }],
  },
  {
    id: 'precinct',
    short: 'Precinct',
    name: '9th Precinct',
    district: 'brick_quarter',
    door: { x: -38, z: 10.3, yaw: 0 },
    size: { w: 14, d: 10, h: 3.8 },
    floor: '#94a3b8',
    wall: '#dbeafe',
    trim: '#1e3a8a',
    light: '#f0f6ff',
    windows: 2,
    furniture: [
      { kind: 'counter', x: 0, z: 1.6, color: '#1e3a8a' },
      { kind: 'desk', x: -4, z: -2.4 },
      { kind: 'desk', x: 0, z: -2.4 },
      { kind: 'chair', x: -4, z: -1.4, rot: 2 },
      { kind: 'locker', x: 6.3, z: -3.6, rot: 3 },
      { kind: 'locker', x: 6.3, z: -2.4, rot: 3 },
      { kind: 'cell', x: 5, z: 1.5 },
      { kind: 'plant', x: -6, z: 4 },
    ],
    people: [
      { x: -4, z: -3.3, yaw: 0.3, look: 'officer' },
    ],
    services: [{ kind: 'cases', x: -2.6, z: 2.7 }],
  },
  {
    id: 'harbor_diner',
    short: 'Diner',
    name: 'Dockside Diner',
    district: 'harborfront',
    door: { x: -62, z: 48.3, yaw: 0 },
    size: { w: 13, d: 9, h: 3.6 },
    floor: '#f1f5f9',
    wall: '#cffafe',
    trim: '#dc2626',
    light: '#fff1f2',
    windows: 3,
    furniture: [
      { kind: 'counter', x: 0, z: -2.8, color: '#dc2626' },
      { kind: 'booth', x: -4.4, z: 1.4 },
      { kind: 'booth', x: -1, z: 1.4 },
      { kind: 'booth', x: 2.4, z: 1.4 },
      { kind: 'fridge', x: 5.6, z: -3.4, rot: 3 },
      { kind: 'plant', x: 5.6, z: 3.4 },
    ],
    people: [
      { x: 0, z: -3.7, yaw: 0, look: 'clerk' },
      { x: -4.4, z: 0.8, yaw: Math.PI, look: 'patron' },
      { x: 2.4, z: 2.0, yaw: 0, look: 'patron' },
    ],
    services: [{ kind: 'meal', x: 0, z: -1.7 }],
  },
  {
    id: 'velvet_casino',
    short: 'Casino',
    name: 'Velvet Crown Casino',
    district: 'velvet_row',
    door: { x: -124, z: -47.4, yaw: 0 },
    size: { w: 18, d: 13, h: 4.6 },
    floor: '#4c0519',
    wall: '#2e1065',
    trim: '#eab308',
    light: '#f5d0fe',
    windows: 0,
    furniture: [
      { kind: 'table', x: -4.5, z: -2.5, color: '#15803d' },
      { kind: 'table', x: 0, z: -2.5, color: '#15803d' },
      { kind: 'table', x: 4.5, z: -2.5, color: '#15803d' },
      { kind: 'chair', x: -4.5, z: -1.6, rot: 2 },
      { kind: 'chair', x: 0, z: -1.6, rot: 2 },
      { kind: 'counter', x: -5.5, z: 3.2, rot: 1, color: '#eab308' },
      { kind: 'booth', x: 5.2, z: 2.6, color: '#7e22ce' },
      { kind: 'plant', x: 7.8, z: -5.4 },
      { kind: 'plant', x: -7.8, z: -5.4 },
      { kind: 'lamp', x: 7.8, z: 5.2 },
    ],
    people: [
      { x: -4.5, z: -3.5, yaw: 0, look: 'clerk' },
      { x: 0, z: -3.5, yaw: 0, look: 'clerk' },
      { x: 4.5, z: -1.6, yaw: Math.PI, look: 'patron' },
      { x: -6.4, z: 3.2, yaw: Math.PI / 2, look: 'patron' },
    ],
    services: [{ kind: 'tip', x: -4.3, z: 3.2 }],
  },
];

export const PLACE_INDEX: Record<string, PlaceDef> = Object.fromEntries(PLACES.map((p) => [p.id, p]));

/** World position of a room's centre. */
export function placeOrigin(id: string): { x: number; z: number } {
  const i = PLACES.findIndex((p) => p.id === id);
  return { x: PLACE_ORIGIN_X + Math.max(0, i) * PLACE_SPACING, z: 0 };
}

/** World position of a point given in a room's local coordinates. */
export function placePoint(id: string, lx: number, lz: number): { x: number; z: number } {
  const o = placeOrigin(id);
  return { x: o.x + lx, z: o.z + lz };
}

/** Inside door of a room (local), a step in from the +z wall. */
export function placeExit(p: PlaceDef): { x: number; z: number } {
  return placePoint(p.id, 0, p.size.d / 2 - 1.1);
}

/** Which room a world point belongs to, if any. */
export function placeAt(x: number, z: number): PlaceDef | null {
  if (x < PLACE_ORIGIN_X - PLACE_SPACING / 2) return null;
  for (const p of PLACES) {
    const o = placeOrigin(p.id);
    if (Math.abs(x - o.x) <= p.size.w / 2 + 1 && Math.abs(z - o.z) <= p.size.d / 2 + 1) return p;
  }
  return null;
}
