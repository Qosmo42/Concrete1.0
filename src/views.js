// Camera presets for the 3D city. Pure maths (no three.js) so the page and
// the CI renderer frame the city identically, and so it can be unit-tested.

import { BLOCK_D, CITY_COLS, BLOCK_W } from './mapping.js';

const MARGIN = 2.5;

/** Distance at which a box of half-extents (across, along) fills the view. */
function fitDistance(across, along, fovDeg, aspect, alongFactor = 0.75) {
  const vHalf = Math.tan((fovDeg * Math.PI) / 360);
  const hHalf = vHalf * aspect;
  return Math.max(across / hHalf, (along * alongFactor) / vHalf);
}

/**
 * @param {object} o
 * @param {number} o.rows     city rows
 * @param {number} o.fov      vertical field of view, degrees
 * @param {number} o.aspect   width / height
 * @param {{x:number,z:number,h:number}} [o.focus] the tallest building (or the city centre)
 * @returns {{skyline, aerial, street}} each { state: {radius, theta, phi}, target: {x,y,z} }
 */
export function viewPresets({ rows, fov = 36, aspect = 16 / 9, focus = { x: 0, z: 0, h: 2 } }) {
  const hx = (CITY_COLS * BLOCK_W) / 2 + MARGIN;
  const hz = (rows * BLOCK_D) / 2 + MARGIN;
  const portrait = aspect < 0.9;
  const turn = portrait ? Math.PI / 2 : 0;
  const yaw = 0.35;
  const c = Math.abs(Math.cos(turn + yaw)); const s = Math.abs(Math.sin(turn + yaw));
  const across = hx * c + hz * s; const along = hx * s + hz * c;
  const aerialR = Math.min(140, Math.max(20, fitDistance(across, along, fov, aspect)));
  const h = Math.max(1, focus.h || 1);

  const skyline = {
    state: { radius: Math.max(12, aerialR * 0.46), theta: turn + 0.45, phi: 1.32 },
    target: { x: focus.x * 0.7, y: Math.min(4, 0.8 + h * 0.3), z: focus.z * 0.5 },
  };
  const aerial = {
    state: { radius: aerialR * 0.95, theta: turn + yaw, phi: 0.85 },
    target: { x: 0, y: 0.5, z: 0 },
  };
  // Street level: down the avenue (a street running along x) nearest the focus building.
  const halfCity = (rows * BLOCK_D) / 2;
  const k = Math.round((focus.z + halfCity) / BLOCK_D);
  const avenueZ = -halfCity + Math.min(rows, Math.max(0, k)) * BLOCK_D;
  const street = {
    state: { radius: 3.4, theta: -Math.PI / 2 + 0.08, phi: 1.46 },
    target: { x: focus.x - 2.2, y: 0.55, z: avenueZ },
  };
  return { skyline, aerial, street };
}

/** 17.25 → "17:15". */
export function formatHour(h) {
  const n = ((Number(h) % 24) + 24) % 24;
  const hh = Math.floor(n); const mm = Math.round((n - hh) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
