/**
 * CircuitLoft — Shared RTL/LTR Viewport-Clamped Context Menu Positioning Helper
 *
 * Guarantees right-click context menus in 3D Workbench, 2D Schematic, and 2D PCB
 * NEVER overflow outside the visible viewport in either RTL (Persian) or LTR (English).
 */

export interface ClampedMenuPosition {
  left: number;
  top: number;
}

export function clampContextMenuPosition(
  clientX: number,
  clientY: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8,
  isRtl = false
): ClampedMenuPosition {
  const safeW = Math.max(120, menuWidth);
  const safeH = Math.max(60, menuHeight);
  const vw = Math.max(safeW + margin * 2, viewportWidth);
  const vh = Math.max(safeH + margin * 2, viewportHeight);

  let left = isRtl ? clientX - safeW : clientX;
  let top = clientY;

  if (left + safeW > vw - margin) {
    left = Math.max(margin, vw - safeW - margin);
  }
  if (top + safeH > vh - margin) {
    top = Math.max(margin, vh - safeH - margin);
  }
  if (left < margin) left = margin;
  if (top < margin) top = margin;

  return { left: Math.round(left), top: Math.round(top) };
}
