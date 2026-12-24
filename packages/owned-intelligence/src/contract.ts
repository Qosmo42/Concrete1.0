/**
 * Restricted deterministic integer expression & .islx contract parser/evaluator.
 * Zero eval(), zero Function(), zero dynamic code generation — parses arithmetic tokens directly.
 * Licensed under Apache-2.0.
 */
import type {
  IntegerDomainRange,
  OwnedIntelligenceContract,
  ParsedRestrictedSource,
} from './types.js';

const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const UNSAFE_SOURCE_RE = /\b(import|require|fetch|process|globalThis|eval|Function|async|await|new|while|for|let|var)\b/;

type Token =
  | { readonly kind: 'num'; readonly value: number }
  | { readonly kind: 'ident'; readonly name: string }
  | { readonly kind: 'op'; readonly op: '+' | '-' | '*' | '(' | ')' };

function tokenizeArithmetic(expr: string): readonly Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (!ch) break;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '(' || ch === ')') {
      tokens.push({ kind: 'op', op: ch });
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < expr.length && /[0-9]/.test(expr[end] ?? '')) end += 1;
      const num = Number(expr.slice(i, end));
      if (!Number.isSafeInteger(num)) {
        throw new Error(`Unsafe integer literal in expression: ${expr.slice(i, end)}`);
      }
      tokens.push({ kind: 'num', value: num });
      i = end;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i + 1;
      while (end < expr.length && /[A-Za-z0-9_.]/.test(expr[end] ?? '')) end += 1;
      tokens.push({ kind: 'ident', name: expr.slice(i, end) });
      i = end;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in restricted expression "${expr}"`);
  }
  return tokens;
}

class ExpressionParser {
  private index = 0;
  private readonly tokens: readonly Token[];
  private readonly env: Readonly<Record<string, number>>;

  public constructor(tokens: readonly Token[], env: Readonly<Record<string, number>>) {
    this.tokens = tokens;
    this.env = env;
  }

  public parseComplete(): number {
    const result = this.parseAdditive();
    if (this.index !== this.tokens.length) {
      throw new Error('Unexpected trailing tokens in arithmetic expression');
    }
    return result;
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private consume(): Token {
    const token = this.tokens[this.index];
    if (!token) throw new Error('Unexpected end of arithmetic expression');
    this.index += 1;
    return token;
  }

  private parseAdditive(): number {
    let left = this.parseMultiplicative();
    while (true) {
      const next = this.peek();
      if (!next || next.kind !== 'op' || (next.op !== '+' && next.op !== '-')) break;
      this.consume();
      const right = this.parseMultiplicative();
      left = next.op === '+' ? left + right : left - right;
      if (!Number.isSafeInteger(left)) throw new Error('Integer overflow in additive expression');
    }
    return left;
  }

  private parseMultiplicative(): number {
    let left = this.parseUnary();
    while (true) {
      const next = this.peek();
      if (!next || next.kind !== 'op' || next.op !== '*') break;
      this.consume();
      const right = this.parseUnary();
      left = left * right;
      if (!Number.isSafeInteger(left)) throw new Error('Integer overflow in multiplicative expression');
    }
    return left;
  }

  private parseUnary(): number {
    const next = this.peek();
    if (next && next.kind === 'op' && next.op === '-') {
      this.consume();
      const val = -this.parseUnary();
      if (!Number.isSafeInteger(val)) throw new Error('Integer overflow in unary negation');
      return val;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const token = this.consume();
    if (token.kind === 'num') return token.value;
    if (token.kind === 'ident') {
      const val = this.env[token.name];
      if (val === undefined || !Number.isSafeInteger(val)) {
        throw new Error(`Unbound identifier "${token.name}" in restricted expression`);
      }
      return val;
    }
    if (token.kind === 'op' && token.op === '(') {
      const inner = this.parseAdditive();
      const closing = this.consume();
      if (closing.kind !== 'op' || closing.op !== ')') {
        throw new Error('Expected closing parenthesis ")"');
      }
      return inner;
    }
    throw new Error('Expected number, identifier, or parenthesized expression');
  }
}

export function evaluateRestrictedExpression(
  expression: string,
  bindings: Readonly<Record<string, number>>,
): number {
  const tokens = tokenizeArithmetic(expression);
  if (tokens.length === 0) throw new Error('Empty arithmetic expression');
  return new ExpressionParser(tokens, bindings).parseComplete();
}

export function parseRestrictedSource(sourceText: string): ParsedRestrictedSource {
  const stripped = sourceText
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .trim();
  if (!stripped || stripped.length > 24_000) {
    throw new Error('Source file must be non-empty and at most 24,000 characters');
  }
  if (UNSAFE_SOURCE_RE.test(stripped)) {
    throw new Error('Source file contains disallowed non-pure keywords');
  }
  const match = stripped.match(
    /^(?:export\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*(?::\s*number\s*)?\{\s*return\s+([^;{}]+);\s*\}$/,
  );
  if (!match) {
    throw new Error('Source must be a single pure integer function returning an arithmetic expression');
  }
  const fnName = match[1] ?? '';
  const rawParams = (match[2] ?? '').trim();
  const expression = (match[3] ?? '').trim();
  if (!IDENTIFIER_RE.test(fnName) || !expression) {
    throw new Error('Invalid function identifier or empty return expression');
  }
  const params = rawParams
    ? rawParams.split(',').map((part) => {
        const cleaned = part.trim().replace(/\s*:\s*number\s*$/, '').trim();
        if (!IDENTIFIER_RE.test(cleaned)) {
          throw new Error(`Unsupported parameter declaration "${part.trim()}"`);
        }
        return cleaned;
      })
    : [];
  if (params.length === 0 || params.length > 8 || new Set(params).size !== params.length) {
    throw new Error('Function must declare between 1 and 8 distinct integer parameters');
  }
  // Validate expression syntax at parse time using zeroed bindings.
  const probeBindings: Record<string, number> = {};
  for (const param of params) probeBindings[param] = 0;
  evaluateRestrictedExpression(expression, probeBindings);

  return { fnName, params, expression };
}

export function parseContract(contractText: string): {
  readonly contract: OwnedIntelligenceContract;
  readonly bounds: Readonly<Record<string, IntegerDomainRange>>;
} {
  if (!contractText || contractText.length > 64_000) {
    throw new Error('Contract JSON must be non-empty and at most 64,000 bytes');
  }
  const raw = JSON.parse(contractText) as Partial<OwnedIntelligenceContract>;
  if (
    raw.schemaVersion !== undefined &&
    raw.schemaVersion !== 'owned-intelligence.contract.v1'
  ) {
    throw new Error(`Unsupported contract schemaVersion "${String(raw.schemaVersion)}"`);
  }
  if (typeof raw.fnName !== 'string' || !IDENTIFIER_RE.test(raw.fnName)) {
    throw new Error('Contract fnName must be a valid identifier');
  }
  if (
    !Array.isArray(raw.params) ||
    raw.params.length === 0 ||
    raw.params.length > 8 ||
    !raw.params.every((p): p is string => typeof p === 'string' && IDENTIFIER_RE.test(p)) ||
    new Set(raw.params).size !== raw.params.length
  ) {
    throw new Error('Contract params must be 1..8 distinct parameter names');
  }
  const pre = raw.normativeContract?.preconditions;
  const post = raw.normativeContract?.postconditions;
  if (
    !Array.isArray(pre) ||
    pre.length === 0 ||
    !pre.every((c): c is string => typeof c === 'string' && c.trim().length > 0) ||
    !Array.isArray(post) ||
    post.length === 0 ||
    !post.every((c): c is string => typeof c === 'string' && c.trim().length > 0)
  ) {
    throw new Error('Contract must specify non-empty preconditions and postconditions');
  }
  if (!Array.isArray(raw.independentTestVectors) || raw.independentTestVectors.length < 2) {
    throw new Error('Contract requires at least 2 independentTestVectors');
  }

  const distinctInputs = new Set<string>();
  const vectors = raw.independentTestVectors.map((vec) => {
    if (
      !vec ||
      !Array.isArray(vec.args) ||
      vec.args.length !== raw.params!.length ||
      !vec.args.every((n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n)) ||
      typeof vec.expected !== 'number' ||
      !Number.isSafeInteger(vec.expected)
    ) {
      throw new Error('Each independentTestVector must have safe integer args matching params and an integer expected value');
    }
    distinctInputs.add(JSON.stringify(vec.args));
    return { args: [...vec.args], expected: vec.expected };
  });
  if (distinctInputs.size < 2) {
    throw new Error('independentTestVectors must contain at least 2 distinct argument tuples');
  }

  const mins: Record<string, number> = {};
  const maxs: Record<string, number> = {};
  for (const clause of pre) {
    const m = clause.trim().match(/^input\.([A-Za-z_][A-Za-z0-9_]*)\s*(>=|<=|>|<|==)\s*(-?\d+)$/);
    if (!m) {
      throw new Error(`Unsupported precondition clause "${clause}"`);
    }
    const param = m[1] ?? '';
    const op = m[2] ?? '';
    const bound = Number(m[3]);
    if (!raw.params.includes(param) || !Number.isSafeInteger(bound)) {
      throw new Error(`Precondition references unknown parameter or unsafe bound: "${clause}"`);
    }
    if (op === '>=') mins[param] = Math.max(mins[param] ?? Number.MIN_SAFE_INTEGER, bound);
    else if (op === '>') mins[param] = Math.max(mins[param] ?? Number.MIN_SAFE_INTEGER, bound + 1);
    else if (op === '<=') maxs[param] = Math.min(maxs[param] ?? Number.MAX_SAFE_INTEGER, bound);
    else if (op === '<') maxs[param] = Math.min(maxs[param] ?? Number.MAX_SAFE_INTEGER, bound - 1);
    else if (op === '==') {
      mins[param] = Math.max(mins[param] ?? Number.MIN_SAFE_INTEGER, bound);
      maxs[param] = Math.min(maxs[param] ?? Number.MAX_SAFE_INTEGER, bound);
    }
  }

  const bounds: Record<string, IntegerDomainRange> = {};
  for (const param of raw.params) {
    const min = mins[param];
    const max = maxs[param];
    if (min === undefined || max === undefined || min > max) {
      throw new Error(`Parameter "${param}" must have closed lower and upper integer bounds (min <= max)`);
    }
    bounds[param] = { min, max };
  }

  const contract: OwnedIntelligenceContract = {
    ...(raw.schemaVersion ? { schemaVersion: raw.schemaVersion } : {}),
    fnName: raw.fnName,
    params: [...raw.params],
    normativeContract: {
      preconditions: [...pre],
      postconditions: [...post],
    },
    independentTestVectors: vectors,
  };

  return { contract, bounds };
}

export function checkPostconditions(
  postconditions: readonly string[],
  params: readonly string[],
  args: readonly number[],
  resultValue: number,
): boolean {
  const bindings: Record<string, number> = { 'result.value': resultValue };
  for (let i = 0; i < params.length; i += 1) {
    const name = params[i];
    const arg = args[i];
    if (name !== undefined && arg !== undefined) {
      bindings[name] = arg;
      bindings[`input.${name}`] = arg;
    }
  }
  for (const clause of postconditions) {
    const m = clause.trim().match(/^result\.value\s*(==|>=|<=|>|<)\s*(.+)$/);
    if (!m) return false;
    const op = m[1] ?? '';
    const rhsExpr = m[2] ?? '';
    const rhs = evaluateRestrictedExpression(rhsExpr, bindings);
    if (op === '==' && resultValue !== rhs) return false;
    if (op === '>=' && !(resultValue >= rhs)) return false;
    if (op === '<=' && !(resultValue <= rhs)) return false;
    if (op === '>' && !(resultValue > rhs)) return false;
    if (op === '<' && !(resultValue < rhs)) return false;
  }
  return true;
}
