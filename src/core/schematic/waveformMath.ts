/**
 * CircuitLoft — Pure Safe Waveform Expression Calculator (OrCAD Probe Math Engine)
 *
 * Zero-eval recursive-descent parser & vectorized evaluator operating on live MNA
 * Transient, DC Sweep, AC Bode, and Bias traces.
 *
 * Supports:
 *  - Signal references: `V(N1)`, `V(N1,N2)`, `V(N1−N2)`, `V(R1.1)`, `I(R1)`, `W(R1)`, `P(R1)`
 *  - Engineering SI suffixes: `1k`, `2.2M`, `100m`, `4.7u`, `10n`, `1p`, `1e-3`, `pi`, `e`, `t`/`x`
 *  - Arithmetic & power: `+`, `-`, `*`, `/`, `^`, unary `-`/`+`, parentheses `(...)`
 *  - Engineering functions: `ABS`, `SQRT`, `DB`, `DB10`, `LOG10`, `LN`/`LOG`, `EXP`, `SIN`, `COS`, `TAN`,
 *    `AVG`, `RMS`, `DERIV`/`D` (dx/dt), `INTEG`/`S` (∫x dt), `MIN`, `MAX`
 *  - Automatic SI unit inference (`V / I -> Ω`, `V * I -> W`, `DB(...) -> dB`, `DERIV(V) -> V/s`, `INTEG(W) -> J`)
 */

import type { PSpiceAnalysisResult, PSpiceTrace } from './types';

export type WaveformMathEvalResult =
  | {
      ok: true;
      trace: PSpiceTrace;
      expression: string;
    }
  | {
      ok: false;
      errorFa: string;
      errorEn: string;
    };

export interface WaveformCalcPreset {
  id: string;
  labelFa: string;
  labelEn: string;
  formula: string;
  descFa: string;
  descEn: string;
}

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'signal'; raw: string }
  | { kind: 'ident'; name: string }
  | { kind: 'op'; op: '+' | '-' | '*' | '/' | '^' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'comma' };

const SI_MULT: Record<string, number> = {
  G: 1e9,
  M: 1e6,
  k: 1e3,
  K: 1e3,
  m: 1e-3,
  u: 1e-6,
  'µ': 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
};

const KNOWN_FUNCS = new Set([
  'ABS',
  'SQRT',
  'DB',
  'DB10',
  'LOG10',
  'LOG',
  'LN',
  'EXP',
  'SIN',
  'COS',
  'TAN',
  'AVG',
  'RMS',
  'DERIV',
  'D',
  'INTEG',
  'S',
  'MIN',
  'MAX',
]);

export function normalizeSignalKey(label: string): string {
  return label
    .trim()
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .toUpperCase();
}

function tokenizeExpression(expr: string): { ok: true; tokens: Token[] } | { ok: false; errorFa: string; errorEn: string } {
  const s = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-');
  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number with optional scientific notation or engineering suffix
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < s.length && /[0-9]/.test(s[i + 1]))) {
      const start = i;
      while (i < s.length && /[0-9.]/.test(s[i])) i++;
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        const expStart = i;
        i++;
        if (i < s.length && (s[i] === '+' || s[i] === '-')) i++;
        const digitsStart = i;
        while (i < s.length && /[0-9]/.test(s[i])) i++;
        if (i === digitsStart) {
          i = expStart;
        }
      }
      let num = Number(s.slice(start, i));
      if (!Number.isFinite(num)) {
        return {
          ok: false,
          errorFa: `عدد نامعتبر در عبارت: "${s.slice(start, i)}"`,
          errorEn: `Invalid number "${s.slice(start, i)}"`,
        };
      }
      if (i < s.length && SI_MULT[s[i]] !== undefined && (i + 1 >= s.length || !/[A-Za-z0-9_]/.test(s[i + 1]))) {
        num *= SI_MULT[s[i]];
        i++;
      }
      tokens.push({ kind: 'number', value: num });
      continue;
    }

    // Signal call like V(...), I(...), W(...), P(...) — capture balanced inner text directly
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < s.length && /[A-Za-z0-9_.]/.test(s[i])) i++;
      const word = s.slice(start, i);
      const upper = word.toUpperCase();

      // Check for signal probes: V(...), I(...), W(...), P(...), dB(V(...)) -> dB is a function, V/I/W/P are signal refs!
      if ((upper === 'V' || upper === 'I' || upper === 'W' || upper === 'P') && s[i] === '(') {
        let depth = 1;
        let j = i + 1;
        while (j < s.length && depth > 0) {
          if (s[j] === '(') depth++;
          else if (s[j] === ')') depth--;
          j++;
        }
        if (depth !== 0) {
          return {
            ok: false,
            errorFa: `پرانتز بسته برای سیگنال ${word}(...) یافت نشد.`,
            errorEn: `Missing closing ')' for signal ${word}(...).`,
          };
        }
        const fullSig = s.slice(start, j);
        tokens.push({ kind: 'signal', raw: fullSig });
        i = j;
        continue;
      }

      tokens.push({ kind: 'ident', name: word });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ kind: 'op', op: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma' });
      i++;
      continue;
    }

    return {
      ok: false,
      errorFa: `کاراکتر غیرمجاز در فرمول: "${ch}"`,
      errorEn: `Unexpected character "${ch}" in expression`,
    };
  }

  if (tokens.length === 0) {
    return {
      ok: false,
      errorFa: 'لطفاً یک فرمول وارد کنید (مثلاً V(N1) / I(R1)).',
      errorEn: 'Please enter a formula (e.g. V(N1) / I(R1)).',
    };
  }

  return { ok: true, tokens };
}

interface DimVec {
  v: number; // Voltage exponent
  a: number; // Current exponent
  t: number; // Time exponent
  db?: boolean;
}

interface EvalVal {
  values: number[];
  dim: DimVec;
}

const DIM_NONE: DimVec = { v: 0, a: 0, t: 0 };

function unitToDim(unit: PSpiceTrace['unit']): DimVec {
  switch (unit) {
    case 'V':
      return { v: 1, a: 0, t: 0 };
    case 'A':
      return { v: 0, a: 1, t: 0 };
    case 'W':
      return { v: 1, a: 1, t: 0 };
    case 'Ω':
      return { v: 1, a: -1, t: 0 };
    case 'J':
      return { v: 1, a: 1, t: 1 };
    case 'V/s':
      return { v: 1, a: 0, t: -1 };
    case 'dB':
      return { v: 0, a: 0, t: 0, db: true };
    default:
      return DIM_NONE;
  }
}

function dimToUnit(dim: DimVec): PSpiceTrace['unit'] {
  if (dim.db) return 'dB';
  if (dim.v === 1 && dim.a === 0 && dim.t === 0) return 'V';
  if (dim.v === 0 && dim.a === 1 && dim.t === 0) return 'A';
  if (dim.v === 1 && dim.a === 1 && dim.t === 0) return 'W';
  if (dim.v === 1 && dim.a === -1 && dim.t === 0) return 'Ω';
  if (dim.v === 1 && dim.a === 1 && dim.t === 1) return 'J';
  if (dim.v === 1 && dim.a === 0 && dim.t === -1) return 'V/s';
  return '';
}

function computeStats(vals: number[]): { min: number; max: number; avg: number; rms: number; vpp: number } {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (const v of vals) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    sumSq += v * v;
    count++;
  }
  if (count === 0) return { min: 0, max: 0, avg: 0, rms: 0, vpp: 0 };
  return {
    min,
    max,
    avg: sum / count,
    rms: Math.sqrt(sumSq / count),
    vpp: max - min,
  };
}

/**
 * Evaluate a user-supplied waveform math formula (e.g. `V(N1) / I(R1)`, `V(N1) * I(R1)`,
 * `dB(V(N2) / V(N1))`, `DERIV(V(N1))`, `INTEG(V(N1) * I(R1))`) over an active analysis result.
 */
export function evaluateWaveformExpression(
  expression: string,
  result: PSpiceAnalysisResult | null,
  extraTraces: ReadonlyArray<PSpiceTrace> = [],
  color = '#f97316',
  id = `calc_${Date.now()}`
): WaveformMathEvalResult {
  if (!result || result.xValues.length === 0) {
    return {
      ok: false,
      errorFa: 'ابتدا تحلیل مدار را اجرا کنید تا داده‌های موج آماده شوند.',
      errorEn: 'Run a circuit analysis first so waveform samples are available.',
    };
  }

  const tokRes = tokenizeExpression(expression);
  if (!tokRes.ok) return tokRes;
  const tokens = tokRes.tokens;
  const n = result.xValues.length;
  const xs = result.xValues;

  // Build normalized signal lookup table across traces, availableSignals, and custom traces
  const signalMap = new Map<string, PSpiceTrace>();
  const registerTrace = (tr: PSpiceTrace) => {
    if (tr.values.length !== n) return;
    const k = normalizeSignalKey(tr.label);
    if (!signalMap.has(k)) signalMap.set(k, tr);
    // Also register P(X) alias for W(X) and strip `dB(...)` wrapper in AC mode if helpful
    if (k.startsWith('W(')) {
      const pAlias = `P${k.slice(1)}`;
      if (!signalMap.has(pAlias)) signalMap.set(pAlias, tr);
    }
    if (k.startsWith('DB(') && k.endsWith(')')) {
      const inner = k.slice(3, -1);
      if (!signalMap.has(inner)) signalMap.set(inner, tr);
    }
  };
  for (const tr of result.traces) registerTrace(tr);
  for (const tr of result.availableSignals ?? []) registerTrace(tr);
  for (const tr of extraTraces) registerTrace(tr);

  const resolveSignal = (raw: string): EvalVal | null => {
    const key = normalizeSignalKey(raw);
    const direct = signalMap.get(key);
    if (direct) {
      return { values: [...direct.values], dim: unitToDim(direct.unit) };
    }
    // Support differential shorthand `V(A,B)` or `V(A-B)` when both `V(A)` and `V(B)` exist!
    const diffMatch = key.match(/^V\(([^,()-]+)[,-]([^,()-]+)\)$/);
    if (diffMatch) {
      const a = signalMap.get(`V(${diffMatch[1]})`);
      const b = signalMap.get(`V(${diffMatch[2]})`);
      if (a && b) {
        return {
          values: a.values.map((va, idx) => va - b.values[idx]),
          dim: { v: 1, a: 0, t: 0 },
        };
      }
    }
    return null;
  };

  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  const parseExpr = (): EvalVal => {
    let left = parseTerm();
    while (peek()?.kind === 'op' && (peek() as { op: string }).op.match(/^[+-]$/)) {
      const op = (consume() as { op: '+' | '-' }).op;
      const right = parseTerm();
      const out = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        out[i] = op === '+' ? left.values[i] + right.values[i] : left.values[i] - right.values[i];
      }
      const sameDim =
        left.dim.v === right.dim.v && left.dim.a === right.dim.a && left.dim.t === right.dim.t;
      left = {
        values: out,
        dim: sameDim ? left.dim : left.dim.v || left.dim.a ? left.dim : right.dim,
      };
    }
    return left;
  };

  const parseTerm = (): EvalVal => {
    let left = parsePower();
    while (peek()?.kind === 'op' && (peek() as { op: string }).op.match(/^[*/]$/)) {
      const op = (consume() as { op: '*' | '/' }).op;
      const right = parsePower();
      const out = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        if (op === '*') {
          out[i] = left.values[i] * right.values[i];
        } else {
          const den = right.values[i];
          if (!Number.isFinite(den) || Math.abs(den) < 1e-12) {
            out[i] = Number.NaN;
          } else {
            out[i] = left.values[i] / den;
          }
        }
      }
      const nextDim: DimVec =
        op === '*'
          ? { v: left.dim.v + right.dim.v, a: left.dim.a + right.dim.a, t: left.dim.t + right.dim.t }
          : { v: left.dim.v - right.dim.v, a: left.dim.a - right.dim.a, t: left.dim.t - right.dim.t };
      left = { values: out, dim: nextDim };
    }
    return left;
  };

  const parsePower = (): EvalVal => {
    const base = parseUnary();
    if (peek()?.kind === 'op' && (peek() as { op: string }).op === '^') {
      consume();
      const exp = parsePower();
      const out = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        out[i] = Math.pow(base.values[i], exp.values[i]);
      }
      return { values: out, dim: DIM_NONE };
    }
    return base;
  };

  const parseUnary = (): EvalVal => {
    if (peek()?.kind === 'op' && ((peek() as { op: string }).op === '-' || (peek() as { op: string }).op === '+')) {
      const op = (consume() as { op: '+' | '-' }).op;
      const inner = parseUnary();
      if (op === '-') {
        return { values: inner.values.map((v) => -v), dim: inner.dim };
      }
      return inner;
    }
    return parsePrimary();
  };

  const evalFunction = (fnUpper: string, args: EvalVal[]): EvalVal => {
    if (args.length === 0) {
      throw {
        errorFa: `تابع ${fnUpper} حداقل به یک آرگومان نیاز دارد.`,
        errorEn: `Function ${fnUpper}() requires at least one argument.`,
      };
    }
    const a = args[0];
    if (fnUpper === 'ABS') return { values: a.values.map((v) => Math.abs(v)), dim: a.dim };
    if (fnUpper === 'SQRT') return { values: a.values.map((v) => (v >= 0 ? Math.sqrt(v) : Number.NaN)), dim: DIM_NONE };
    if (fnUpper === 'DB') {
      return {
        values: a.values.map((v) => 20 * Math.log10(Math.max(Math.abs(v), 1e-12))),
        dim: { v: 0, a: 0, t: 0, db: true },
      };
    }
    if (fnUpper === 'DB10') {
      return {
        values: a.values.map((v) => 10 * Math.log10(Math.max(Math.abs(v), 1e-12))),
        dim: { v: 0, a: 0, t: 0, db: true },
      };
    }
    if (fnUpper === 'LOG10') return { values: a.values.map((v) => (v > 0 ? Math.log10(v) : Number.NaN)), dim: DIM_NONE };
    if (fnUpper === 'LN' || fnUpper === 'LOG') {
      return { values: a.values.map((v) => (v > 0 ? Math.log(v) : Number.NaN)), dim: DIM_NONE };
    }
    if (fnUpper === 'EXP') return { values: a.values.map((v) => Math.exp(Math.max(-50, Math.min(50, v)))), dim: DIM_NONE };
    if (fnUpper === 'SIN') return { values: a.values.map((v) => Math.sin(v)), dim: DIM_NONE };
    if (fnUpper === 'COS') return { values: a.values.map((v) => Math.cos(v)), dim: DIM_NONE };
    if (fnUpper === 'TAN') return { values: a.values.map((v) => Math.tan(v)), dim: DIM_NONE };
    if (fnUpper === 'AVG') {
      const mean = computeStats(a.values).avg;
      return { values: new Array<number>(n).fill(mean), dim: a.dim };
    }
    if (fnUpper === 'RMS') {
      const rms = computeStats(a.values).rms;
      return { values: new Array<number>(n).fill(rms), dim: a.dim };
    }
    if (fnUpper === 'DERIV' || fnUpper === 'D') {
      const out = new Array<number>(n).fill(0);
      for (let i = 0; i < n; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(n - 1, i + 1);
        const dx = xs[i1] - xs[i0];
        out[i] = Math.abs(dx) > 1e-15 ? (a.values[i1] - a.values[i0]) / dx : 0;
      }
      return {
        values: out,
        dim: result.xUnit === 's' ? { v: a.dim.v, a: a.dim.a, t: a.dim.t - 1 } : DIM_NONE,
      };
    }
    if (fnUpper === 'INTEG' || fnUpper === 'S') {
      const out = new Array<number>(n).fill(0);
      let acc = 0;
      for (let i = 1; i < n; i++) {
        const dx = xs[i] - xs[i - 1];
        const y0 = Number.isFinite(a.values[i - 1]) ? a.values[i - 1] : 0;
        const y1 = Number.isFinite(a.values[i]) ? a.values[i] : 0;
        acc += 0.5 * (y0 + y1) * dx;
        out[i] = acc;
      }
      return {
        values: out,
        dim: result.xUnit === 's' ? { v: a.dim.v, a: a.dim.a, t: a.dim.t + 1 } : DIM_NONE,
      };
    }
    if ((fnUpper === 'MIN' || fnUpper === 'MAX') && args.length >= 2) {
      const b = args[1];
      const out = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        out[i] = fnUpper === 'MIN' ? Math.min(a.values[i], b.values[i]) : Math.max(a.values[i], b.values[i]);
      }
      return { values: out, dim: a.dim };
    }
    throw {
      errorFa: `تابع ناشناخته: ${fnUpper}`,
      errorEn: `Unknown function "${fnUpper}"`,
    };
  };

  const parsePrimary = (): EvalVal => {
    const tk = peek();
    if (!tk) {
      throw {
        errorFa: 'فرمول ناقص است — مقدار یا سیگنال مورد انتظار یافت نشد.',
        errorEn: 'Unexpected end of expression.',
      };
    }

    if (tk.kind === 'number') {
      consume();
      return { values: new Array<number>(n).fill(tk.value), dim: DIM_NONE };
    }

    if (tk.kind === 'signal') {
      consume();
      const resolved = resolveSignal(tk.raw);
      if (!resolved) {
        throw {
          errorFa: `سیگنال "${tk.raw}" در مدار فعلی پیدا نشد — یکی از سیگنال‌های لیست را انتخاب کنید.`,
          errorEn: `Signal "${tk.raw}" not found in active circuit.`,
        };
      }
      return resolved;
    }

    if (tk.kind === 'ident') {
      consume();
      const upper = tk.name.toUpperCase();
      if (peek()?.kind === 'lparen' && KNOWN_FUNCS.has(upper)) {
        consume(); // '('
        const args: EvalVal[] = [];
        if (peek()?.kind !== 'rparen') {
          args.push(parseExpr());
          while (peek()?.kind === 'comma') {
            consume();
            args.push(parseExpr());
          }
        }
        if (peek()?.kind !== 'rparen') {
          throw {
            errorFa: `پرانتز بسته برای تابع ${tk.name}(...) فراموش شده است.`,
            errorEn: `Missing closing ')' for ${tk.name}(...).`,
          };
        }
        consume(); // ')'
        return evalFunction(upper, args);
      }

      if (upper === 'PI') return { values: new Array<number>(n).fill(Math.PI), dim: DIM_NONE };
      if (upper === 'E') return { values: new Array<number>(n).fill(Math.E), dim: DIM_NONE };
      if (upper === 'T' || upper === 'X' || upper === 'F' || upper === 'FREQ') {
        return { values: [...xs], dim: result.xUnit === 's' ? { v: 0, a: 0, t: 1 } : DIM_NONE };
      }

      // Allow referencing a trace directly by bare name if exact match exists
      const byName = signalMap.get(upper);
      if (byName) {
        return { values: [...byName.values], dim: unitToDim(byName.unit) };
      }

      throw {
        errorFa: `شناسه ناشناخته "${tk.name}" — برای سیگنال‌ها از V(N1)، I(R1) یا W(R1) استفاده کنید.`,
        errorEn: `Unknown identifier "${tk.name}" — use V(N1), I(R1), or W(R1).`,
      };
    }

    if (tk.kind === 'lparen') {
      consume();
      const val = parseExpr();
      if (peek()?.kind !== 'rparen') {
        throw {
          errorFa: 'پرانتز بسته ")" در فرمول وجود ندارد.',
          errorEn: 'Missing closing parenthesis ")".',
        };
      }
      consume();
      return val;
    }

    throw {
      errorFa: 'ساختار فرمول نامعتبر است.',
      errorEn: 'Invalid expression syntax.',
    };
  };

  try {
    const evaluated = parseExpr();
    if (pos < tokens.length) {
      return {
        ok: false,
        errorFa: 'بخش اضافی در انتهای فرمول وجود دارد — عملگر (+، -، *، /) را بررسی کنید.',
        errorEn: 'Unexpected trailing tokens — check operators (+, -, *, /).',
      };
    }

    const finiteCount = evaluated.values.filter((v) => Number.isFinite(v)).length;
    if (finiteCount === 0) {
      return {
        ok: false,
        errorFa: 'نتیجه فرمول نامعین است (احتمالاً تقسیم بر جریان یا ولتاژ صفر).',
        errorEn: 'Expression evaluated to undefined/NaN (possible division by zero).',
      };
    }

    const unit = dimToUnit(evaluated.dim);
    const stats = computeStats(evaluated.values);
    const cleanLabel = expression.trim();

    return {
      ok: true,
      expression: cleanLabel,
      trace: {
        id,
        label: cleanLabel,
        unit,
        color,
        values: evaluated.values,
        ...stats,
      },
    };
  } catch (err) {
    const e = err as { errorFa?: string; errorEn?: string };
    return {
      ok: false,
      errorFa: e?.errorFa ?? 'خطا در تحلیل فرمول ریاضی.',
      errorEn: e?.errorEn ?? 'Failed to parse mathematical expression.',
    };
  }
}

/**
 * Build smart one-click engineering calculator presets tailored to the active circuit's real signals
 * (e.g., Resistance R = V/I, Instantaneous Power P = V*I, Gain V2/V1, dB Gain, Differential V1-V2, Slew Rate dV/dt).
 */
export function buildWaveformCalcPresets(result: PSpiceAnalysisResult | null): WaveformCalcPreset[] {
  if (!result) return [];
  const pool = [...result.traces, ...(result.availableSignals ?? [])];
  const seen = new Set<string>();
  const voltages: PSpiceTrace[] = [];
  const currents: PSpiceTrace[] = [];
  const powers: PSpiceTrace[] = [];

  for (const tr of pool) {
    const k = normalizeSignalKey(tr.label);
    if (seen.has(k)) continue;
    seen.add(k);
    if (tr.unit === 'V') voltages.push(tr);
    else if (tr.unit === 'A') currents.push(tr);
    else if (tr.unit === 'W') powers.push(tr);
  }

  const v1 = voltages[0]?.label;
  const v2 = voltages[1]?.label;
  const i1 = currents[0]?.label;
  const p1 = powers[0]?.label;

  const presets: WaveformCalcPreset[] = [];
  if (v1 && i1) {
    presets.push({
      id: 'preset-ohm',
      labelFa: 'مقاومت / امپدانس (V ÷ I)',
      labelEn: 'Resistance / Impedance (V / I)',
      formula: `${v1} / ${i1}`,
      descFa: 'تقسیم ولتاژ بر جریان برای محاسبه مقاومت یا امپدانس لحظه‌ای (Ω)',
      descEn: 'Divide voltage by current to compute instantaneous resistance / impedance (Ω)',
    });
    presets.push({
      id: 'preset-power',
      labelFa: 'توان لحظه‌ای (V × I)',
      labelEn: 'Instantaneous Power (V * I)',
      formula: `${v1} * ${i1}`,
      descFa: 'حاصل‌ضرب ولتاژ در جریان (W)',
      descEn: 'Multiply voltage and current for instantaneous power (W)',
    });
  }
  if (v1 && v2) {
    presets.push({
      id: 'preset-diff',
      labelFa: 'اختلاف ولتاژ (V₁ − V₂)',
      labelEn: 'Voltage Difference (V1 - V2)',
      formula: `${v1} - ${v2}`,
      descFa: 'افت ولتاژ بین دو گره مدار (V)',
      descEn: 'Differential voltage drop between two nodes (V)',
    });
    presets.push({
      id: 'preset-gain',
      labelFa: 'نسبت / بهره ولتاژ (V₂ ÷ V₁)',
      labelEn: 'Voltage Gain (V2 / V1)',
      formula: `${v2} / ${v1}`,
      descFa: 'نسبت دامنه خروجی به ورودی',
      descEn: 'Transfer ratio of node 2 to node 1',
    });
    presets.push({
      id: 'preset-db',
      labelFa: 'بهره دسی‌بل dB(V₂/V₁)',
      labelEn: 'Gain in dB',
      formula: `DB(${v2} / ${v1})`,
      descFa: 'بهره لگاریتمی برحسب دسی‌بل (20·log10)',
      descEn: 'Logarithmic gain in decibels (20·log10)',
    });
  }
  if (v1 && result.xUnit === 's') {
    presets.push({
      id: 'preset-deriv',
      labelFa: 'نرخ تغییر (dV/dt)',
      labelEn: 'Slew Rate (dV/dt)',
      formula: `DERIV(${v1})`,
      descFa: 'مشتق زمانی ولتاژ (V/s)',
      descEn: 'Time derivative of voltage (V/s)',
    });
  }
  if ((p1 || (v1 && i1)) && result.xUnit === 's') {
    const pExpr = p1 ?? `${v1} * ${i1}`;
    presets.push({
      id: 'preset-energy',
      labelFa: 'انرژی تجمعی (∫P dt)',
      labelEn: 'Cumulative Energy (∫P dt)',
      formula: `INTEG(${pExpr})`,
      descFa: 'انتگرال توان برحسب زمان (ژول J)',
      descEn: 'Time integral of power (Joules J)',
    });
  }
  return presets;
}
