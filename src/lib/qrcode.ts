/**
 * Pure TypeScript, zero-dependency ISO/IEC 18004 QR Code encoder.
 * Supports Byte mode (UTF-8), Error Correction Level L, Versions 1–40 (up to 2,953 bytes).
 */

export interface QrMatrix {
  version: number;
  size: number;
  modules: Uint8Array; // size * size, 1 = dark, 0 = light
}

// Level L table: [ecPerBlock, g1Blocks, g1DataCw, g2Blocks, g2DataCw] for versions 1..40
const EC_L_TABLE: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [7, 1, 19, 0, 0],       // V1
  [10, 1, 34, 0, 0],      // V2
  [15, 1, 55, 0, 0],      // V3
  [20, 1, 80, 0, 0],      // V4
  [26, 1, 108, 0, 0],     // V5
  [18, 2, 68, 0, 0],      // V6
  [20, 2, 78, 0, 0],      // V7
  [24, 2, 97, 0, 0],      // V8
  [30, 2, 116, 0, 0],     // V9
  [18, 2, 68, 2, 69],     // V10
  [20, 4, 81, 0, 0],      // V11
  [24, 2, 92, 2, 93],     // V12
  [26, 4, 107, 0, 0],     // V13
  [30, 3, 115, 1, 116],   // V14
  [22, 5, 87, 1, 88],     // V15
  [24, 5, 98, 1, 99],     // V16
  [28, 1, 107, 5, 108],   // V17
  [30, 5, 120, 1, 121],   // V18
  [28, 3, 113, 4, 114],   // V19
  [28, 3, 107, 5, 108],   // V20
  [28, 4, 116, 4, 117],   // V21
  [28, 2, 111, 7, 112],   // V22
  [30, 4, 121, 5, 122],   // V23
  [30, 6, 117, 4, 118],   // V24
  [26, 8, 106, 4, 107],   // V25
  [28, 10, 114, 2, 115],  // V26
  [30, 8, 122, 4, 123],   // V27
  [30, 3, 117, 10, 118],  // V28
  [30, 7, 116, 7, 117],   // V29
  [30, 5, 115, 10, 116],  // V30
  [30, 13, 115, 3, 116],  // V31
  [30, 17, 115, 0, 0],    // V32
  [30, 17, 115, 1, 116],  // V33
  [30, 13, 115, 6, 116],  // V34
  [30, 12, 121, 7, 122],  // V35
  [30, 6, 121, 14, 122],  // V36
  [30, 17, 122, 4, 123],  // V37
  [30, 4, 122, 18, 123],  // V38
  [30, 20, 117, 4, 118],  // V39
  [30, 19, 118, 6, 119],  // V40
];

// Alignment pattern center coordinates for versions 1..40
const ALIGN_POS: ReadonlyArray<readonly number[]> = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90],
  [6, 28, 50, 72, 94],
  [6, 26, 50, 74, 98],
  [6, 30, 54, 78, 102],
  [6, 28, 54, 80, 106],
  [6, 32, 58, 84, 110],
  [6, 30, 58, 86, 114],
  [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122],
  [6, 30, 54, 78, 102, 126],
  [6, 26, 52, 78, 104, 130],
  [6, 30, 56, 82, 108, 134],
  [6, 34, 60, 86, 112, 138],
  [6, 30, 58, 86, 114, 142],
  [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150],
  [6, 24, 50, 76, 102, 128, 154],
  [6, 28, 54, 80, 106, 132, 158],
  [6, 32, 58, 84, 110, 136, 162],
  [6, 26, 54, 82, 110, 138, 166],
  [6, 30, 58, 86, 114, 142, 170],
];

// GF(256) exp/log tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

function chooseVersion(byteLen: number): number {
  for (let v = 1; v <= 40; v++) {
    const [, g1b, g1d, g2b, g2d] = EC_L_TABLE[v - 1];
    const totalDataCw = g1b * g1d + g2b * g2d;
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLen * 8;
    if (Math.ceil(neededBits / 8) <= totalDataCw) {
      return v;
    }
  }
  throw new Error('Payload exceeds QR Version 40 capacity (2,953 bytes).');
}

function encodeDataCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [, g1b, g1d, g2b, g2d] = EC_L_TABLE[version - 1];
  const totalDataCw = g1b * g1d + g2b * g2d;
  const bits: number[] = [];

  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode 0100 (Byte)
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  // Terminator (up to 4 zero bits)
  const totalBits = totalDataCw * 8;
  const termLen = Math.min(4, totalBits - bits.length);
  pushBits(0, termLen);

  // Align to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(totalDataCw);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) {
      b = (b << 1) | bits[i * 8 + k];
    }
    out[i] = b;
  }

  // Pad codewords alternating 0xEC, 0x11
  let padIdx = 0;
  for (let i = byteCount; i < totalDataCw; i++) {
    out[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx++;
  }
  return out;
}

function interleaveBlocks(dataCw: Uint8Array, version: number): Uint8Array {
  const [ecPerBlock, g1b, g1d, g2b, g2d] = EC_L_TABLE[version - 1];
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < g1b; i++) {
    const blk = dataCw.slice(offset, offset + g1d);
    offset += g1d;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, ecPerBlock));
  }
  for (let i = 0; i < g2b; i++) {
    const blk = dataCw.slice(offset, offset + g2d);
    offset += g2d;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, ecPerBlock));
  }

  const maxDataLen = Math.max(g1d, g2d);
  const totalLen = dataCw.length + (g1b + g2b) * ecPerBlock;
  const result = new Uint8Array(totalLen);
  let pos = 0;

  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) {
        result[pos++] = dataBlocks[b][i];
      }
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      result[pos++] = ecBlocks[b][i];
    }
  }
  return result;
}

function bchFormatBits(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function bchVersionBits(version: number): number {
  let rem = version << 12;
  const poly = 0b1111100100101;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function scorePenalty(modules: Uint8Array, size: number): number {
  let penalty = 0;

  // Rule 1: consecutive same-color runs >= 5
  for (let r = 0; r < size; r++) {
    let run = 1;
    let prev = modules[r * size];
    for (let c = 1; c < size; c++) {
      const cur = modules[r * size + c];
      if (cur === prev) {
        run++;
      } else {
        if (run >= 5) penalty += 3 + (run - 5);
        prev = cur;
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    let prev = modules[c];
    for (let r = 1; r < size; r++) {
      const cur = modules[r * size + c];
      if (cur === prev) {
        run++;
      } else {
        if (run >= 5) penalty += 3 + (run - 5);
        prev = cur;
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r * size + c];
      if (
        v === modules[r * size + c + 1] &&
        v === modules[(r + 1) * size + c] &&
        v === modules[(r + 1) * size + c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 4: dark ratio balance
  let dark = 0;
  for (let i = 0; i < modules.length; i++) dark += modules[i];
  const pct = (dark * 100) / modules.length;
  penalty += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return penalty;
}

export function encodeQrCode(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const size = 17 + version * 4;
  const dataCw = encodeDataCodewords(bytes, version);
  const allCw = interleaveBlocks(dataCw, version);

  const base = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    base[r * size + c] = dark ? 1 : 0;
    isFunc[r * size + c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, onBorder || inCenter);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Alignment patterns
  const pos = ALIGN_POS[version - 1];
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      const r = pos[i];
      const c = pos[j];
      // Skip overlapping finder regions
      if (isFunc[r * size + c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info cells
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8 * size + i]) isFunc[8 * size + i] = 1;
    if (!isFunc[i * size + 8]) isFunc[i * size + 8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8 * size + (size - 1 - i)] = 1;
    isFunc[(size - 1 - i) * size + 8] = 1;
  }

  // Version info for versions 7..40
  if (version >= 7) {
    const vBits = bchVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(b, a, bit);
      setFunc(a, b, bit);
    }
  }

  // Place data bits in zig-zag columns
  let bitIdx = 0;
  const totalDataBits = allCw.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const idx = r * size + c;
        if (isFunc[idx]) continue;
        let bit = 0;
        if (bitIdx < totalDataBits) {
          bit = (allCw[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        base[idx] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate masks 0..7 and select lowest penalty
  let bestModules = new Uint8Array(size * size);
  let bestScore = Infinity;

  // EC Level L indicator bits = 01
  const ecLevelBits = 0b01;

  for (let mask = 0; mask < 8; mask++) {
    const trial = new Uint8Array(base);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        if (!isFunc[idx] && maskBit(mask, r, c)) {
          trial[idx] ^= 1;
        }
      }
    }

    // Write format info bits
    const fmt = bchFormatBits(ecLevelBits, mask);
    for (let i = 0; i <= 5; i++) trial[8 * size + i] = (fmt >>> i) & 1;
    trial[8 * size + 7] = (fmt >>> 6) & 1;
    trial[8 * size + 8] = (fmt >>> 7) & 1;
    trial[7 * size + 8] = (fmt >>> 8) & 1;
    for (let i = 9; i < 15; i++) trial[(14 - i) * size + 8] = (fmt >>> i) & 1;

    for (let i = 0; i < 8; i++) trial[8 * size + (size - 1 - i)] = (fmt >>> i) & 1;
    for (let i = 8; i < 15; i++) trial[(size - 15 + i) * size + 8] = (fmt >>> i) & 1;
    trial[(size - 8) * size + 8] = 1;

    const score = scorePenalty(trial, size);
    if (score < bestScore) {
      bestScore = score;
      bestModules = trial;
    }
  }

  return { version, size, modules: bestModules };
}
