/**
 * CircuitLoft — 2D PCB Silkscreen Label Collision-Free Layout Resolver (P2-19)
 *
 * Prevents silkscreen designator/value text labels (e.g. `J_PWR · +5.0V DC` vs `R1 · 1 kΩ`)
 * from colliding horizontally or vertically on compact boards (`40×30 mm` Lab #01, etc.)
 * using lightweight bounding-box candidate search with 2-line compact fallback.
 */

import type { PcbBoardDocument, PcbFootprint } from './types';

export interface SilkscreenBoxMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ResolvedSilkscreenLabel {
  footprintId: string;
  /** Offset relative to footprint center (drawX, drawY) in mm */
  localX: number;
  /** Baseline Y of first text line relative to footprint center in mm */
  localY: number;
  /** One or two lines of upright silkscreen text */
  lines: string[];
  fontSize: number;
  lineHeight: number;
  /** World-space bounding box in board mm for collision verification */
  box: SilkscreenBoxMm;
}

function boxesOverlap2D(a: SilkscreenBoxMm, b: SilkscreenBoxMm, padMm: number): boolean {
  return !(
    a.maxX + padMm <= b.minX ||
    b.maxX + padMm <= a.minX ||
    a.maxY + padMm <= b.minY ||
    b.maxY + padMm <= a.minY
  );
}

function computeLabelBox(
  worldX: number,
  worldBaselineY: number,
  lines: string[],
  fontSize: number,
  lineHeight: number
): SilkscreenBoxMm {
  let maxChars = 0;
  for (const ln of lines) {
    if (ln.length > maxChars) maxChars = ln.length;
  }
  const wMm = Math.max(2.0, maxChars * fontSize * 0.62);
  const topY = worldBaselineY - fontSize * 0.85;
  const botY = worldBaselineY + (lines.length - 1) * lineHeight + fontSize * 0.25;
  return {
    minX: worldX - wMm / 2,
    maxX: worldX + wMm / 2,
    minY: topY,
    maxY: botY,
  };
}

/**
 * Resolve non-overlapping 2D silkscreen label placements for all footprints on a PCB.
 */
export function resolveSilkscreenLabels(
  doc: Pick<PcbBoardDocument, 'widthMm' | 'heightMm' | 'footprints'>,
  liveOverrides?: ReadonlyMap<string, { xMm: number; yMm: number }>
): Record<string, ResolvedSilkscreenLabel> {
  const result: Record<string, ResolvedSilkscreenLabel> = {};
  const placedBoxes: SilkscreenBoxMm[] = [];
  const compactBoard = doc.widthMm <= 62 || doc.heightMm <= 42;
  const baseFontSize = compactBoard ? 1.55 : 1.75;
  const minPadMm = 0.5;
  const boardPadX = 1.0;
  const boardPadTop = 1.6;
  const boardPadBot = 0.9;

  // Deterministic order: top-to-bottom, left-to-right so primary power headers & left-side parts anchor cleanly
  const ordered: Array<{ fp: PcbFootprint; drawX: number; drawY: number }> = doc.footprints
    .map((fp) => {
      const ov = liveOverrides?.get(fp.id);
      return {
        fp,
        drawX: ov ? ov.xMm : fp.xMm,
        drawY: ov ? ov.yMm : fp.yMm,
      };
    })
    .sort((a, b) => (Math.abs(a.drawY - b.drawY) > 2.5 ? a.drawY - b.drawY : a.drawX - b.drawX));

  for (const { fp, drawX, drawY } of ordered) {
    const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
    const rotHalfH = (isRot90 ? fp.widthMm : fp.heightMm) / 2;
    const singleLine = fp.value ? `${fp.designator} · ${fp.value}` : fp.designator;
    const twoLines = fp.value ? [fp.designator, fp.value] : [fp.designator];

    const clampWorldPos = (
      wx: number,
      wy: number,
      lines: string[],
      fontSize: number,
      lineHeight: number
    ): { wx: number; wy: number; box: SilkscreenBoxMm } => {
      const box0 = computeLabelBox(wx, wy, lines, fontSize, lineHeight);
      const halfW = (box0.maxX - box0.minX) / 2;
      const clampedX = Math.max(
        boardPadX + halfW,
        Math.min(doc.widthMm - boardPadX - halfW, wx)
      );
      const minBaseline = boardPadTop + fontSize * 0.85;
      const maxBaseline =
        doc.heightMm - boardPadBot - (lines.length - 1) * lineHeight - fontSize * 0.25;
      const clampedY = Math.max(minBaseline, Math.min(Math.max(minBaseline, maxBaseline), wy));
      return {
        wx: clampedX,
        wy: clampedY,
        box: computeLabelBox(clampedX, clampedY, lines, fontSize, lineHeight),
      };
    };

    const yAbove = drawY - rotHalfH - 1.15;
    const yBelow = drawY + rotHalfH + 1.15 + baseFontSize * 0.85;
    const lineH = baseFontSize * 1.18;
    const compactFont = Math.max(1.3, baseFontSize - 0.2);
    const compactLineH = compactFont * 1.16;

    const candidates: Array<{
      wx: number;
      wy: number;
      lines: string[];
      fontSize: number;
      lineHeight: number;
    }> = [
      // 1. Default upright single-line directly above footprint
      { wx: drawX, wy: yAbove, lines: [singleLine], fontSize: baseFontSize, lineHeight: lineH },
      // 2. Directly below footprint (cleanest separation when two footprints share a row!)
      { wx: drawX, wy: yBelow, lines: [singleLine], fontSize: baseFontSize, lineHeight: lineH },
      // 3. Compact 2-line stack above / below (cuts horizontal width in half!)
      {
        wx: drawX,
        wy: yAbove - (twoLines.length > 1 ? compactLineH : 0),
        lines: twoLines,
        fontSize: compactFont,
        lineHeight: compactLineH,
      },
      { wx: drawX, wy: yBelow, lines: twoLines, fontSize: compactFont, lineHeight: compactLineH },
      // 4. Vertical stagger above / below
      { wx: drawX, wy: yAbove - 2.2, lines: [singleLine], fontSize: compactFont, lineHeight: compactLineH },
      { wx: drawX, wy: yBelow + 2.2, lines: [singleLine], fontSize: compactFont, lineHeight: compactLineH },
      // 5. Horizontal nudge left / right with 2-line stack
      { wx: drawX - 3.5, wy: yAbove, lines: twoLines, fontSize: compactFont, lineHeight: compactLineH },
      { wx: drawX + 3.5, wy: yAbove, lines: twoLines, fontSize: compactFont, lineHeight: compactLineH },
      { wx: drawX - 3.5, wy: yBelow, lines: twoLines, fontSize: compactFont, lineHeight: compactLineH },
      { wx: drawX + 3.5, wy: yBelow, lines: twoLines, fontSize: compactFont, lineHeight: compactLineH },
      // 6. Compact designator-only fallback above/below
      { wx: drawX, wy: yAbove, lines: [fp.designator], fontSize: compactFont, lineHeight: compactLineH },
      { wx: drawX, wy: yBelow, lines: [fp.designator], fontSize: compactFont, lineHeight: compactLineH },
    ];

    let chosen: {
      wx: number;
      wy: number;
      lines: string[];
      fontSize: number;
      lineHeight: number;
      box: SilkscreenBoxMm;
    } | null = null;

    for (const cand of candidates) {
      const clamped = clampWorldPos(cand.wx, cand.wy, cand.lines, cand.fontSize, cand.lineHeight);
      const collides = placedBoxes.some((b) => boxesOverlap2D(clamped.box, b, minPadMm));
      if (!collides) {
        chosen = {
          wx: clamped.wx,
          wy: clamped.wy,
          lines: cand.lines,
          fontSize: cand.fontSize,
          lineHeight: cand.lineHeight,
          box: clamped.box,
        };
        break;
      }
    }

    if (!chosen) {
      const fb = clampWorldPos(drawX, yAbove, [fp.designator], compactFont, compactLineH);
      chosen = {
        wx: fb.wx,
        wy: fb.wy,
        lines: [fp.designator],
        fontSize: compactFont,
        lineHeight: compactLineH,
        box: fb.box,
      };
    }

    placedBoxes.push(chosen.box);
    result[fp.id] = {
      footprintId: fp.id,
      localX: Number((chosen.wx - drawX).toFixed(3)),
      localY: Number((chosen.wy - drawY).toFixed(3)),
      lines: chosen.lines,
      fontSize: chosen.fontSize,
      lineHeight: chosen.lineHeight,
      box: chosen.box,
    };
  }

  return result;
}
