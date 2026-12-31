/**
 * CircuitLoft — Phase 6 TRUE 1-Bit Binary Pixel Display Engine
 *
 * Authentic hardware-accurate binary dot-matrix displays with ZERO `ctx.fillText()` calls:
 *  1. Complete 5×8 HD44780 / 5×7 SSD1306 Binary Bitmap Font ROM (`FONT_5X8` / `FONT_5X7`)
 *  2. `Oled128x64Framebuffer`: Strict 1-bit `128 × 64` `Uint8Array(8192)` (strictly `0 | 1`!),
 *     dual-zone SSD1306 hardware rendering (top 16 rows yellow `#ffd43b`, bottom 48 rows cyan `#38d9ff`)
 *     blitted onto `512 × 256` (`4×4` cell = `3×3` solid pixel + `1px` physical dark pixel gap).
 *  3. `Lcd16x4DotMatrix`: Strict 1-bit `16 cols × 4 rows` of `5 × 8` binary liquid-crystal dots
 *     (`Uint8Array(2560)`, strictly `0 | 1`!), rendered onto backlit yellow-green glass (`#9ac836`)
 *     with crisp dark polarized liquid-crystal dots (`#16260b`) and authentic faint unactivated dots.
 */

export const OLED_WIDTH = 128;
export const OLED_HEIGHT = 64;
export const OLED_YELLOW_ROWS = 16;
export const OLED_CANVAS_WIDTH = 512; // 128 * 4 px/pixel
export const OLED_CANVAS_HEIGHT = 256; // 64 * 4 px/pixel

export const LCD_COLS = 16;
export const LCD_ROWS = 4;
export const LCD_CELL_W = 5;
export const LCD_CELL_H = 8;
export const LCD_CANVAS_WIDTH = 640; // Clean integer dot pitch (6x6 dot + 1px gap per cell)
export const LCD_CANVAS_HEIGHT = 256;

export interface LcdRenderData {
  lines: [string, string, string, string];
  backlightOn: boolean;
  contrast?: number;
}

export interface OledRenderData {
  header: string;
  statusBadge: string;
  primaryText: string;
  footerText: string;
  sparkline: number[];
}

// ---------------------------------------------------------------------------
// Complete 5×8 (5×7 + descender) Binary Bitmap Pixel Font ROM
// Each glyph is 8 rows × 5 columns; bit 4 (0x10) = leftmost dot, bit 0 (0x01) = rightmost dot.
// ---------------------------------------------------------------------------

export const FONT_5X8: Readonly<Record<string, readonly number[]>> = {
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04, 0x00],
  '"': [0x0a, 0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00],
  '#': [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a, 0x00],
  '$': [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04, 0x00],
  '%': [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03, 0x00],
  '&': [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d, 0x00],
  "'": [0x06, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02, 0x00],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08, 0x00],
  '*': [0x00, 0x04, 0x15, 0x0e, 0x15, 0x04, 0x00, 0x00],
  '+': [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00, 0x00],
  ',': [0x00, 0x00, 0x00, 0x00, 0x00, 0x06, 0x04, 0x08],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c, 0x00],
  '/': [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x00, 0x00],

  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e, 0x00],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e, 0x00],
  '2': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f, 0x00],
  '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e, 0x00],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02, 0x00],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e, 0x00],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e, 0x00],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08, 0x00],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e, 0x00],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c, 0x00],

  ':': [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00, 0x00],
  ';': [0x00, 0x06, 0x06, 0x00, 0x06, 0x04, 0x08, 0x00],
  '<': [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02, 0x00],
  '=': [0x00, 0x00, 0x1f, 0x00, 0x1f, 0x00, 0x00, 0x00],
  '>': [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08, 0x00],
  '?': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04, 0x00],
  '@': [0x0e, 0x11, 0x17, 0x15, 0x17, 0x10, 0x0e, 0x00],

  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11, 0x00],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e, 0x00],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e, 0x00],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c, 0x00],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f, 0x00],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10, 0x00],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f, 0x00],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11, 0x00],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e, 0x00],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c, 0x00],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11, 0x00],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f, 0x00],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11, 0x00],
  N: [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x00],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e, 0x00],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10, 0x00],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d, 0x00],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11, 0x00],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e, 0x00],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x00],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e, 0x00],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04, 0x00],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11, 0x00],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11, 0x00],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04, 0x00],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f, 0x00],

  '[': [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e, 0x00],
  '\\': [0x00, 0x10, 0x08, 0x04, 0x02, 0x01, 0x00, 0x00],
  ']': [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e, 0x00],
  '^': [0x04, 0x0a, 0x11, 0x00, 0x00, 0x00, 0x00, 0x00],
  '_': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f, 0x00],
  '`': [0x08, 0x04, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00],

  a: [0x00, 0x00, 0x0e, 0x01, 0x0f, 0x11, 0x0f, 0x00],
  b: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1e, 0x00],
  c: [0x00, 0x00, 0x0e, 0x10, 0x10, 0x11, 0x0e, 0x00],
  d: [0x01, 0x01, 0x0d, 0x13, 0x11, 0x11, 0x0f, 0x00],
  e: [0x00, 0x00, 0x0e, 0x11, 0x1f, 0x10, 0x0e, 0x00],
  f: [0x06, 0x09, 0x08, 0x1c, 0x08, 0x08, 0x08, 0x00],
  g: [0x00, 0x00, 0x0f, 0x11, 0x0f, 0x01, 0x0e, 0x00],
  h: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11, 0x00],
  i: [0x04, 0x00, 0x0c, 0x04, 0x04, 0x04, 0x0e, 0x00],
  j: [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0c, 0x00],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12, 0x00],
  l: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e, 0x00],
  m: [0x00, 0x00, 0x1a, 0x15, 0x15, 0x15, 0x11, 0x00],
  n: [0x00, 0x00, 0x16, 0x19, 0x11, 0x11, 0x11, 0x00],
  o: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x11, 0x0e, 0x00],
  p: [0x00, 0x00, 0x1e, 0x11, 0x1e, 0x10, 0x10, 0x00],
  q: [0x00, 0x00, 0x0d, 0x13, 0x0f, 0x01, 0x01, 0x00],
  r: [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10, 0x00],
  s: [0x00, 0x00, 0x0e, 0x10, 0x0e, 0x01, 0x1e, 0x00],
  t: [0x08, 0x08, 0x1c, 0x08, 0x08, 0x09, 0x06, 0x00],
  u: [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0d, 0x00],
  v: [0x00, 0x00, 0x11, 0x11, 0x11, 0x0a, 0x04, 0x00],
  w: [0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x0a, 0x00],
  x: [0x00, 0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x00],
  y: [0x00, 0x00, 0x11, 0x11, 0x0f, 0x01, 0x0e, 0x00],
  z: [0x00, 0x00, 0x1f, 0x02, 0x04, 0x08, 0x1f, 0x00],

  '{': [0x02, 0x04, 0x04, 0x08, 0x04, 0x04, 0x02, 0x00],
  '|': [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x00],
  '}': [0x08, 0x04, 0x04, 0x02, 0x04, 0x04, 0x08, 0x00],
  '~': [0x00, 0x00, 0x08, 0x15, 0x02, 0x00, 0x00, 0x00],

  // Special Engineering & HD44780 Extended Glyphs
  '°': [0x06, 0x09, 0x09, 0x06, 0x00, 0x00, 0x00, 0x00],
  '•': [0x00, 0x00, 0x06, 0x0f, 0x06, 0x00, 0x00, 0x00],
  '←': [0x00, 0x04, 0x08, 0x1f, 0x08, 0x04, 0x00, 0x00],
  '→': [0x00, 0x04, 0x02, 0x1f, 0x02, 0x04, 0x00, 0x00],
  '↑': [0x04, 0x0e, 0x15, 0x04, 0x04, 0x04, 0x00, 0x00],
  '↓': [0x04, 0x04, 0x04, 0x15, 0x0e, 0x04, 0x00, 0x00],
  '█': [0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f, 0x1f],
  'Ω': [0x0e, 0x11, 0x11, 0x11, 0x0a, 0x0a, 0x1b, 0x00],
  'µ': [0x00, 0x00, 0x11, 0x11, 0x11, 0x1e, 0x10, 0x10],
  '±': [0x04, 0x04, 0x1f, 0x04, 0x04, 0x00, 0x1f, 0x00],
};

/** Alias for 5×7 OLED usage (first 7 rows of FONT_5X8) */
export const FONT_5X7 = FONT_5X8;

const FALLBACK_GLYPH: readonly number[] = [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04, 0x00];

export function getGlyph5x8(ch: string): readonly number[] {
  if (!ch) return FONT_5X8[' '];
  const g = FONT_5X8[ch];
  if (g) return g;
  const upper = FONT_5X8[ch.toUpperCase()];
  return upper ?? FALLBACK_GLYPH;
}

// ---------------------------------------------------------------------------
// 1. Oled128x64Framebuffer — Strict 1-Bit Binary 128×64 Pixel Matrix
// ---------------------------------------------------------------------------

export class Oled128x64Framebuffer {
  public readonly width = OLED_WIDTH;
  public readonly height = OLED_HEIGHT;
  /** Strictly binary 0 | 1 pixel array of length 8192 (128 * 64) */
  public readonly pixels: Uint8Array = new Uint8Array(OLED_WIDTH * OLED_HEIGHT);

  public clear(): void {
    this.pixels.fill(0);
  }

  public setPixel(x: number, y: number, on: boolean | 0 | 1 = 1): void {
    const xi = Math.trunc(x);
    const yi = Math.trunc(y);
    if (xi < 0 || xi >= this.width || yi < 0 || yi >= this.height) return;
    this.pixels[yi * this.width + xi] = on ? 1 : 0;
  }

  public getPixel(x: number, y: number): 0 | 1 {
    const xi = Math.trunc(x);
    const yi = Math.trunc(y);
    if (xi < 0 || xi >= this.width || yi < 0 || yi >= this.height) return 0;
    return this.pixels[yi * this.width + xi] ? 1 : 0;
  }

  /** Integer Bresenham line algorithm — strictly binary 0/1 pixels, zero anti-aliasing */
  public drawLine(x0: number, y0: number, x1: number, y1: number, on: boolean | 0 | 1 = 1): void {
    let cx = Math.round(x0);
    let cy = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);
    const dx = Math.abs(tx - cx);
    const dy = -Math.abs(ty - cy);
    const sx = cx < tx ? 1 : -1;
    const sy = cy < ty ? 1 : -1;
    let err = dx + dy;

    while (true) {
      this.setPixel(cx, cy, on);
      if (cx === tx && cy === ty) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        cx += sx;
      }
      if (e2 <= dx) {
        err += dx;
        cy += sy;
      }
    }
  }

  public drawRect(x: number, y: number, w: number, h: number, on: boolean | 0 | 1 = 1): void {
    if (w <= 0 || h <= 0) return;
    const x2 = x + w - 1;
    const y2 = y + h - 1;
    this.drawLine(x, y, x2, y, on);
    this.drawLine(x, y2, x2, y2, on);
    this.drawLine(x, y, x, y2, on);
    this.drawLine(x2, y, x2, y2, on);
  }

  public fillRect(x: number, y: number, w: number, h: number, on: boolean | 0 | 1 = 1): void {
    const x0 = Math.max(0, Math.trunc(x));
    const y0 = Math.max(0, Math.trunc(y));
    const x1 = Math.min(this.width, Math.trunc(x + w));
    const y1 = Math.min(this.height, Math.trunc(y + h));
    const val = on ? 1 : 0;
    for (let py = y0; py < y1; py++) {
      const rowOff = py * this.width;
      for (let px = x0; px < x1; px++) {
        this.pixels[rowOff + px] = val;
      }
    }
  }

  public drawChar5x7(x: number, y: number, ch: string, scale = 1, on: boolean | 0 | 1 = 1): void {
    const s = Math.max(1, Math.trunc(scale));
    const glyph = getGlyph5x8(ch);
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row] ?? 0;
      for (let col = 0; col < 5; col++) {
        if ((bits & (1 << (4 - col))) !== 0) {
          if (s === 1) {
            this.setPixel(x + col, y + row, on);
          } else {
            this.fillRect(x + col * s, y + row * s, s, s, on);
          }
        }
      }
    }
  }

  public drawText(x: number, y: number, str: string, scale = 1, on: boolean | 0 | 1 = 1): void {
    const s = Math.max(1, Math.trunc(scale));
    const adv = 6 * s;
    let cx = Math.trunc(x);
    for (let i = 0; i < str.length; i++) {
      this.drawChar5x7(cx, y, str[i], s, on);
      cx += adv;
    }
  }

  public drawSparkline(x: number, y: number, w: number, h: number, samples: readonly number[]): void {
    if (w < 4 || h < 4) return;
    // Dotted hardware baseline + subtle corner ticks
    for (let gx = x; gx < x + w; gx += 4) {
      this.setPixel(gx, y + h - 1, 1);
    }
    this.drawLine(x, y, x, y + h - 1, 1);

    if (samples.length < 2) return;
    const innerX = x + 2;
    const innerW = Math.max(1, w - 4);
    const innerH = Math.max(1, h - 3);
    const yBot = y + h - 2;

    let prevX = innerX;
    let prevY = yBot - Math.round(Math.max(0, Math.min(1, samples[0])) * innerH);
    for (let i = 1; i < samples.length; i++) {
      const nx = innerX + Math.round((i / (samples.length - 1)) * innerW);
      const ny = yBot - Math.round(Math.max(0, Math.min(1, samples[i])) * innerH);
      this.drawLine(prevX, prevY, nx, ny, 1);
      prevX = nx;
      prevY = ny;
    }
  }

  /** Count how many binary pixels are ON (useful for diagnostics & tests) */
  public countLitPixels(): number {
    let count = 0;
    for (let i = 0; i < this.pixels.length; i++) {
      if (this.pixels[i] === 1) count++;
    }
    return count;
  }
}

/**
 * Populate a pure 1-bit `128 × 64` SSD1306 framebuffer from `OledRenderData`:
 *  - Top yellow band (`y = 0..15`): Header left + Status badge right + 1px divider line at `y = 13`
 *  - Bottom cyan band (`y = 16..63`): Bold `scale=2` primary metric (+ optional companion label),
 *    crisp 1-bit Bresenham sparkline, and 1-bit footer bar.
 */
export function populateOled128x64(data: OledRenderData): Oled128x64Framebuffer {
  const fb = new Oled128x64Framebuffer();

  // --- YELLOW ZONE (y = 0..15) ---
  const badge = (data.statusBadge ?? '').trim().slice(0, 7);
  const badgeWidth = badge.length * 6;
  const maxHeaderChars = Math.max(4, Math.floor((OLED_WIDTH - badgeWidth - 8) / 6));
  const header = (data.header ?? '').trim().slice(0, maxHeaderChars);

  fb.drawText(2, 3, header, 1, 1);
  if (badge.length > 0) {
    const bx = OLED_WIDTH - badgeWidth - 2;
    fb.drawText(bx, 3, badge, 1, 1);
  }
  // Crisp 1px horizontal divider inside yellow zone
  fb.drawLine(0, 13, OLED_WIDTH - 1, 13, 1);

  // --- CYAN-BLUE ZONE (y = 16..63) ---
  const primary = (data.primaryText ?? '').trim();
  // Smart split so "24.5°C   48% RH" shows HUGE scale=2 "24.5°C" + crisp "48%RH" beside it without clipping!
  const dualMatch = primary.match(/^([^\s]+°C)\s+(\d+%.*)$/i);
  if (dualMatch) {
    const leftBig = dualMatch[1].slice(0, 7);
    const rightSmall = dualMatch[2].replace(/\s+/g, '').slice(0, 6);
    fb.drawText(2, 18, leftBig, 2, 1);
    const rightX = Math.max(2 + leftBig.length * 12 + 3, OLED_WIDTH - rightSmall.length * 6 - 2);
    fb.drawText(rightX, 20, rightSmall, 1, 1);
    fb.drawText(rightX, 29, 'LIVE', 1, 1);
  } else if (primary.length <= 10) {
    // Fits comfortably at bold scale=2 (10 * 12 = 120 <= 124)
    fb.drawText(2, 18, primary, 2, 1);
  } else {
    // Compact crisp scale=1 with pixel highlight frame
    fb.drawRect(1, 18, OLED_WIDTH - 2, 13, 1);
    fb.drawText(4, 21, primary.slice(0, 20), 1, 1);
  }

  // 1-bit pixel sparkline graph (y = 35..51)
  fb.drawSparkline(2, 36, OLED_WIDTH - 4, 15, data.sparkline ?? []);

  // Footer status line (y = 55..61)
  const footer = (data.footerText ?? '').trim().slice(0, 21);
  fb.drawText(2, 55, footer, 1, 1);

  return fb;
}

/**
 * Render TRUE 1-bit SSD1306 128×64 OLED onto a CanvasTexture (`flipY = false`).
 * ZERO `ctx.fillText()` calls — every physical pixel is blitted strictly ON (`1`) or OFF (`0`)
 * with a crisp dark physical pixel gap so macro zoom reveals genuine individual OLED diodes!
 */
export function renderOled096Canvas(
  ctx: CanvasRenderingContext2D,
  oled: OledRenderData,
  powered = true
): Oled128x64Framebuffer {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.imageSmoothingEnabled = false;

  // Deep obsidian OLED substrate & inter-pixel grid
  ctx.fillStyle = '#06090e';
  ctx.fillRect(0, 0, W, H);

  const fb = powered ? populateOled128x64(oled) : new Oled128x64Framebuffer();

  const cellW = Math.max(1, Math.floor(W / OLED_WIDTH));
  const cellH = Math.max(1, Math.floor(H / OLED_HEIGHT));
  const litW = cellW >= 3 ? cellW - 1 : cellW;
  const litH = cellH >= 3 ? cellH - 1 : cellH;
  const offX = Math.floor((W - cellW * OLED_WIDTH) / 2);
  const offY = Math.floor((H - cellH * OLED_HEIGHT) / 2);

  // Batch fills by exact strict color (4 total fillStyle switches for ultra-fast 60 FPS blitting!)
  // 1. Unlit physical pixel cells (subtle physical diode grid)
  ctx.fillStyle = powered ? '#131108' : '#080b10';
  for (let py = 0; py < OLED_YELLOW_ROWS; py++) {
    const sy = offY + py * cellH;
    const rowOff = py * OLED_WIDTH;
    for (let px = 0; px < OLED_WIDTH; px++) {
      if (!powered || fb.pixels[rowOff + px] === 0) {
        ctx.fillRect(offX + px * cellW, sy, litW, litH);
      }
    }
  }

  ctx.fillStyle = powered ? '#071018' : '#080b10';
  for (let py = OLED_YELLOW_ROWS; py < OLED_HEIGHT; py++) {
    const sy = offY + py * cellH;
    const rowOff = py * OLED_WIDTH;
    for (let px = 0; px < OLED_WIDTH; px++) {
      if (!powered || fb.pixels[rowOff + px] === 0) {
        ctx.fillRect(offX + px * cellW, sy, litW, litH);
      }
    }
  }

  if (!powered) return fb;

  // 2. Lit Yellow Top Band (y = 0..15): strict binary monochrome #ffd43b
  ctx.fillStyle = '#ffd43b';
  for (let py = 0; py < OLED_YELLOW_ROWS; py++) {
    const sy = offY + py * cellH;
    const rowOff = py * OLED_WIDTH;
    for (let px = 0; px < OLED_WIDTH; px++) {
      if (fb.pixels[rowOff + px] === 1) {
        ctx.fillRect(offX + px * cellW, sy, litW, litH);
      }
    }
  }

  // 3. Lit Cyan-Blue Main Band (y = 16..63): strict binary monochrome #38d9ff
  ctx.fillStyle = '#38d9ff';
  for (let py = OLED_YELLOW_ROWS; py < OLED_HEIGHT; py++) {
    const sy = offY + py * cellH;
    const rowOff = py * OLED_WIDTH;
    for (let px = 0; px < OLED_WIDTH; px++) {
      if (fb.pixels[rowOff + px] === 1) {
        ctx.fillRect(offX + px * cellW, sy, litW, litH);
      }
    }
  }

  return fb;
}

// ---------------------------------------------------------------------------
// 2. Lcd16x4DotMatrix — Strict 1-Bit 16×4 Character Matrix of 5×8 Dots
// ---------------------------------------------------------------------------

export class Lcd16x4DotMatrix {
  public readonly cols = LCD_COLS;
  public readonly rows = LCD_ROWS;
  public readonly cellW = LCD_CELL_W;
  public readonly cellH = LCD_CELL_H;
  /** Strictly binary 0 | 1 dot array of length 2560 (16 * 4 * 5 * 8) */
  public readonly dots: Uint8Array = new Uint8Array(LCD_COLS * LCD_ROWS * LCD_CELL_W * LCD_CELL_H);

  private dotIndex(row: number, col: number, dx: number, dy: number): number {
    return (((row * LCD_COLS + col) * LCD_CELL_H + dy) * LCD_CELL_W + dx);
  }

  public clear(): void {
    this.dots.fill(0);
  }

  public setDot(row: number, col: number, dx: number, dy: number, on: boolean | 0 | 1 = 1): void {
    if (
      row < 0 || row >= LCD_ROWS ||
      col < 0 || col >= LCD_COLS ||
      dx < 0 || dx >= LCD_CELL_W ||
      dy < 0 || dy >= LCD_CELL_H
    ) {
      return;
    }
    this.dots[this.dotIndex(row, col, dx, dy)] = on ? 1 : 0;
  }

  public getDot(row: number, col: number, dx: number, dy: number): 0 | 1 {
    if (
      row < 0 || row >= LCD_ROWS ||
      col < 0 || col >= LCD_COLS ||
      dx < 0 || dx >= LCD_CELL_W ||
      dy < 0 || dy >= LCD_CELL_H
    ) {
      return 0;
    }
    return this.dots[this.dotIndex(row, col, dx, dy)] ? 1 : 0;
  }

  public setChar(row: number, col: number, ch: string): void {
    if (row < 0 || row >= LCD_ROWS || col < 0 || col >= LCD_COLS) return;
    const glyph = getGlyph5x8(ch);
    for (let dy = 0; dy < LCD_CELL_H; dy++) {
      const bits = glyph[dy] ?? 0;
      for (let dx = 0; dx < LCD_CELL_W; dx++) {
        this.dots[this.dotIndex(row, col, dx, dy)] = (bits & (1 << (4 - dx))) !== 0 ? 1 : 0;
      }
    }
  }

  public setLines(lines: readonly string[]): void {
    this.clear();
    for (let r = 0; r < LCD_ROWS; r++) {
      const line = lines[r] ?? '';
      for (let c = 0; c < LCD_COLS; c++) {
        this.setChar(r, c, line[c] ?? ' ');
      }
    }
  }

  public countLitDots(): number {
    let count = 0;
    for (let i = 0; i < this.dots.length; i++) {
      if (this.dots[i] === 1) count++;
    }
    return count;
  }
}

export function populateLcd16x4(lines: readonly string[]): Lcd16x4DotMatrix {
  const mat = new Lcd16x4DotMatrix();
  mat.setLines(lines);
  return mat;
}

/**
 * Render TRUE 1-bit HD44780 16×4 Character LCD onto a CanvasTexture (`flipY = false`).
 * ZERO `ctx.fillText()` calls — every single 5×8 liquid-crystal dot inside all 64 character
 * cells is drawn as an exact crisp polarized dark square (`1`) or faint unactivated dot (`0`)!
 */
export function renderLcd16x4Canvas(
  ctx: CanvasRenderingContext2D,
  lcd: LcdRenderData,
  powered = true
): Lcd16x4DotMatrix {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.imageSmoothingEnabled = false;

  // Authentic yellow-green HD44780 glass backdrop
  ctx.fillStyle = !powered ? '#2a3622' : lcd.backlightOn ? '#9ac836' : '#4c5f2b';
  ctx.fillRect(0, 0, W, H);

  const mat = powered ? populateLcd16x4(lcd.lines) : new Lcd16x4DotMatrix();

  // Compute exact integer dot dimensions with crisp physical inter-dot & inter-cell gaps
  // Horizontal budget: 16 cells * (5 * dotStep) + 15 * cellGapX + 2 * marginX <= W
  // Vertical budget:    4 rows  * (8 * dotStep) +  3 * cellGapY + 2 * marginY <= H
  const marginX = Math.max(10, Math.floor(W * 0.032));
  const marginY = Math.max(8, Math.floor(H * 0.045));
  const availW = W - marginX * 2;
  const availH = H - marginY * 2;

  const cellGapX = Math.max(3, Math.floor(availW / 120));
  const cellGapY = Math.max(4, Math.floor(availH / 36));
  const dotStepX = Math.max(2, Math.floor((availW - cellGapX * (LCD_COLS - 1)) / (LCD_COLS * LCD_CELL_W)));
  const dotStepY = Math.max(2, Math.floor((availH - cellGapY * (LCD_ROWS - 1)) / (LCD_ROWS * LCD_CELL_H)));
  const dotStep = Math.min(dotStepX, dotStepY);
  const dotSize = dotStep >= 3 ? dotStep - 1 : dotStep;

  const cellPxW = LCD_CELL_W * dotStep;
  const cellPxH = LCD_CELL_H * dotStep;
  const totalGridW = LCD_COLS * cellPxW + (LCD_COLS - 1) * cellGapX;
  const totalGridH = LCD_ROWS * cellPxH + (LCD_ROWS - 1) * cellGapY;
  const startX = Math.floor((W - totalGridW) / 2);
  const startY = Math.floor((H - totalGridH) / 2);

  // 1. Unactivated liquid-crystal dot matrix (visible even when unpowered/off, like a real HD44780!)
  ctx.fillStyle = !powered
    ? 'rgba(18, 28, 12, 0.16)'
    : lcd.backlightOn
      ? 'rgba(22, 38, 11, 0.14)'
      : 'rgba(18, 30, 10, 0.13)';

  for (let r = 0; r < LCD_ROWS; r++) {
    const cy = startY + r * (cellPxH + cellGapY);
    for (let c = 0; c < LCD_COLS; c++) {
      const cx = startX + c * (cellPxW + cellGapX);
      for (let dy = 0; dy < LCD_CELL_H; dy++) {
        const py = cy + dy * dotStep;
        for (let dx = 0; dx < LCD_CELL_W; dx++) {
          if (!powered || mat.getDot(r, c, dx, dy) === 0) {
            ctx.fillRect(cx + dx * dotStep, py, dotSize, dotSize);
          }
        }
      }
    }
  }

  if (!powered) return mat;

  // 2. Activated polarized dark liquid-crystal dots (strict binary dot === 1)
  ctx.fillStyle = lcd.backlightOn ? '#16260b' : '#1d2d12';
  for (let r = 0; r < LCD_ROWS; r++) {
    const cy = startY + r * (cellPxH + cellGapY);
    for (let c = 0; c < LCD_COLS; c++) {
      const cx = startX + c * (cellPxW + cellGapX);
      for (let dy = 0; dy < LCD_CELL_H; dy++) {
        const py = cy + dy * dotStep;
        for (let dx = 0; dx < LCD_CELL_W; dx++) {
          if (mat.getDot(r, c, dx, dy) === 1) {
            ctx.fillRect(cx + dx * dotStep, py, dotSize, dotSize);
          }
        }
      }
    }
  }

  return mat;
}
