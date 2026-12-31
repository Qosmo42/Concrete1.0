/**
 * CircuitLoft — Phase 8 Safe Engineering Math & LaTeX Segment Parser
 *
 * Splits mixed bilingual (Persian RTL / English LTR) engineering text into plain
 * text, inline LaTeX (`$...$`), and display LaTeX (`$$...$$`) segments for KaTeX.
 *
 * Also auto-detects bare engineering subscript/superscript notation (`V_1`, `V_out`,
 * `V_{out}`, `R_eq`, `I_max`, `A_OL`, `f_c`, `β_F`, `10^{-3}`, `10^6`) while
 * strictly guarding against false positives on filenames (`arduino_uno_r3.glb`),
 * URLs, net/hardware IDs (`NET_010`, `GND_DIG`, `LED_Power`, `Pot_Trim_Screw`),
 * and multi-letter snake_case code identifiers (`my_var`, `pin_D13`).
 */

export interface MathSegment {
  kind: 'text' | 'inline-math' | 'display-math';
  content: string;
}

const GREEK_TO_LATEX: Record<string, string> = {
  'β': '\\beta',
  'α': '\\alpha',
  'ω': '\\omega',
  'τ': '\\tau',
  'Φ': '\\Phi',
  'Δ': '\\Delta',
  'Ω': '\\Omega',
  'π': '\\pi',
  'μ': '\\mu',
};

// Single-letter & Greek physics symbols allowed for automatic subscript conversion
const ALLOWED_SYMBOLS = new Set([
  'V', 'I', 'R', 'C', 'L', 'P', 'Q', 'Z', 'X', 'Y', 'G', 'H',
  'A', 'B', 'E', 'F', 'T', 'N', 'K',
  'f', 't', 'v', 'i', 'r', 'g', 'h', 'k',
  'β', 'α', 'ω', 'τ', 'Φ', 'Δ',
]);

// Matches either:
//  1) single-symbol subscript: e.g. V_out, V_{out}, V_1, I_max, R_DS(on), V_GS(th), β_F
//  2) power of 10: e.g. 10^6, 10^-3, 10^{-3}, 10^{6}
const AUTO_MATH_REGEX =
  /([VIRCLPQZXYGHABEFTNKftvrghkβαωτΦΔ])_(?:\{([A-Za-z0-9()+\-]{1,10})\}|([A-Za-z0-9]{1,4}(?:\((?:th|on|off|sat|max|min)\))?))|10\^(?:\{(-?[A-Za-z0-9]{1,4})\}|(-?\d{1,3}))/g;

const URL_OR_PATH_REGEX =
  /(?:https?:\/\/\S+|www\.\S+|\b[\w./-]+\.(?:glb|gltf|ts|tsx|js|jsx|json|css|html|png|jpg|svg|vclab|py)\b)/gi;

function isWordOrPathChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-z0-9_/.]/.test(ch);
}

function isTrailingWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-z0-9_]/.test(ch);
}

function formatSubscriptLatex(symbol: string, rawSub: string): string {
  const symLatex = GREEK_TO_LATEX[symbol] ?? symbol;
  // Pure digits or single letter (e.g. V_1, f_c, X_L, I_B) stay standard math font;
  // multi-letter descriptors (out, in, max, nom, eq, rms, OL, BE, GS(th), DS(on)) use upright roman.
  if (/^\d+$/.test(rawSub) || /^[A-Za-z]$/.test(rawSub)) {
    return `${symLatex}_{${rawSub}}`;
  }
  return `${symLatex}_{\\mathrm{${rawSub}}}`;
}

function splitAutoMathInPlainText(text: string): MathSegment[] {
  if (!text) return [];

  // Mask URLs and file paths so nothing inside them can ever be converted to math
  const protectedRanges: Array<[number, number]> = [];
  URL_OR_PATH_REGEX.lastIndex = 0;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = URL_OR_PATH_REGEX.exec(text)) !== null) {
    protectedRanges.push([urlMatch.index, urlMatch.index + urlMatch[0].length]);
  }

  const isInsideProtected = (start: number, end: number): boolean =>
    protectedRanges.some(([ps, pe]) => start < pe && end > ps);

  const out: MathSegment[] = [];
  let cursor = 0;
  AUTO_MATH_REGEX.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = AUTO_MATH_REGEX.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;

    if (isInsideProtected(start, end)) continue;

    // Prefix boundary guard: rejects NET_010, GND_DIG, LED_Power, my_var, pin_D13, arduino_uno_r3
    const prevChar = start > 0 ? text[start - 1] : undefined;
    if (isWordOrPathChar(prevChar)) continue;

    // Suffix boundary guard: rejects partial matches like R_1_extra or V_in2_foo
    const nextChar = end < text.length ? text[end] : undefined;
    if (isTrailingWordChar(nextChar)) continue;
    // Reject if immediately followed by a file extension like `.glb` or `.json`
    if (nextChar === '.' && /^\.[A-Za-z]{2,5}(?![A-Za-z0-9])/.test(text.slice(end))) continue;

    let latex: string | null = null;
    if (m[1]) {
      const sym = m[1];
      const sub = m[2] ?? m[3];
      if (ALLOWED_SYMBOLS.has(sym) && sub) {
        latex = formatSubscriptLatex(sym, sub);
      }
    } else {
      const exp = m[4] ?? m[5];
      if (exp) {
        latex = `10^{${exp}}`;
      }
    }

    if (!latex) continue;

    if (start > cursor) {
      out.push({ kind: 'text', content: text.slice(cursor, start) });
    }
    out.push({ kind: 'inline-math', content: latex });
    cursor = end;
  }

  if (cursor < text.length) {
    out.push({ kind: 'text', content: text.slice(cursor) });
  }
  return out;
}

/**
 * Parse mixed engineering text into ordered segments of plain text, inline LaTeX,
 * and display LaTeX ready for KaTeX rendering.
 */
export function parseMathSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  const n = input.length;
  let i = 0;
  let textStart = 0;

  const flushPlain = (endIdx: number) => {
    if (endIdx <= textStart) return;
    const plain = input.slice(textStart, endIdx);
    const subSegs = splitAutoMathInPlainText(plain);
    for (const seg of subSegs) {
      if (seg.kind === 'text' && segments.length > 0 && segments[segments.length - 1].kind === 'text') {
        segments[segments.length - 1].content += seg.content;
      } else {
        segments.push(seg);
      }
    }
  };

  while (i < n) {
    // Escaped dollar sign `\$` -> literal `$`
    if (input[i] === '\\' && i + 1 < n && input[i + 1] === '$') {
      flushPlain(i);
      if (segments.length > 0 && segments[segments.length - 1].kind === 'text') {
        segments[segments.length - 1].content += '$';
      } else {
        segments.push({ kind: 'text', content: '$' });
      }
      i += 2;
      textStart = i;
      continue;
    }

    // Display math: `$$ ... $$`
    if (input[i] === '$' && i + 1 < n && input[i + 1] === '$') {
      const closeIdx = input.indexOf('$$', i + 2);
      if (closeIdx !== -1) {
        const inner = input.slice(i + 2, closeIdx).trim();
        if (inner.length > 0) {
          flushPlain(i);
          segments.push({ kind: 'display-math', content: inner });
          i = closeIdx + 2;
          textStart = i;
          continue;
        }
      }
    }

    // Inline math: `$ ... $` (non-empty, no unescaped newline)
    if (input[i] === '$' && (i + 1 >= n || input[i + 1] !== '$')) {
      let closeIdx = -1;
      for (let j = i + 1; j < n; j++) {
        if (input[j] === '\n') break;
        if (input[j] === '\\' && j + 1 < n) {
          j++;
          continue;
        }
        if (input[j] === '$') {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx !== -1) {
        const rawInner = input.slice(i + 1, closeIdx);
        const trimmed = rawInner.trim();
        // Reject accidental currency spans like `$5 and $10`, while allowing math starting with a digit like `$3 \times 3.3\,\mathrm{k\Omega}$` or `$2 V_f \approx 1.35\,\mathrm{V}$`
        const looksLikeCurrencyPair =
          /^\d[\d,.]*\s+[a-z]{2,}/i.test(rawInner) && !/[\\=+\-*/^_<>×÷±]/.test(rawInner);
        if (trimmed.length > 0 && !looksLikeCurrencyPair) {
          flushPlain(i);
          segments.push({ kind: 'inline-math', content: trimmed });
          i = closeIdx + 1;
          textStart = i;
          continue;
        }
      }
    }

    i++;
  }

  flushPlain(n);
  return segments;
}

/**
 * Convenience predicate to check whether a string contains any math segment.
 */
export function hasMathContent(input: string): boolean {
  return parseMathSegments(input).some((s) => s.kind !== 'text');
}
