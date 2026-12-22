/**
 * Exact 2:1 Isometric Projection & Depth Utilities
 * Tile size: 48x24 pixels (matches cozy_48 sprites with ~36px height).
 */
export const TILE_W = 48;
export const TILE_H = 24;

export function gridToScreen(gx, gy) {
  return {
    x: (gx - gy) * (TILE_W / 2),
    y: (gx + gy) * (TILE_H / 2),
  };
}

export function screenToGrid(sx, sy) {
  const halfW = TILE_W / 2;
  const halfH = TILE_H / 2;
  const gx = (sx / halfW + sy / halfH) / 2;
  const gy = (sy / halfH - sx / halfW) / 2;
  return { gx, gy };
}

/**
 * Determine 4-axis isometric sprite row from movement delta (dgx, dgy):
 * Row 0 = SE (+gx), Row 1 = SW (+gy), Row 2 = NE (-gy), Row 3 = NW (-gx)
 */
export function deltaToDirRow(dgx, dgy, fallback = 0) {
  if (Math.abs(dgx) < 1e-4 && Math.abs(dgy) < 1e-4) return fallback;
  if (Math.abs(dgx) >= Math.abs(dgy)) {
    return dgx > 0 ? 0 : 3; // SE : NW
  }
  return dgy > 0 ? 1 : 2; // SW : NE
}
