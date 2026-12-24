type Tok = { t: "num" | "id" | "op"; v: string; p: number };
function lex(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i));
    if (num) { if (s[i + num[0].length] === ".") throw new SyntaxError(`bad number at ${i}`); out.push({ t: "num", v: num[0], p: i }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { out.push({ t: "id", v: id[0], p: i }); i += id[0].length; continue; }
    if ("+-*/^(),".includes(c)) { out.push({ t: "op", v: c, p: i }); i++; continue; }
    throw new SyntaxError(`unexpected '${c}' at ${i}`);
  }
  return out;
}
const FUNCS: Record<string, [number, number, (...a: number[]) => number]> = {
  min: [1, Infinity, (...a) => Math.min(...a)],
  max: [1, Infinity, (...a) => Math.max(...a)],
  abs: [1, 1, (x) => Math.abs(x)],
  round: [1, 2, (x, d = 0) => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d)) / 10 ** d],
  clamp: [3, 3, (x, lo, hi) => Math.min(Math.max(x, lo), hi)],
};
export function evaluate(expr: string, vars: Record<string, number>): number {
  const toks = lex(expr);
  let k = 0;
  const peek = () => toks[k];
  const isOp = (v: string) => peek() !== undefined && peek().t === "op" && peek().v === v;
  const fin = (x: number) => { if (!Number.isFinite(x)) throw new RangeError("non-finite result"); return x; };
  function expect(v: string) { if (!isOp(v)) throw new SyntaxError(`expected '${v}'`); k++; }
  function parseExpr(): number {
    let x = parseTerm();
    while (isOp("+") || isOp("-")) { const o = toks[k++].v; const y = parseTerm(); x = fin(o === "+" ? x + y : x - y); }
    return x;
  }
  function parseTerm(): number {
    let x = parseUnary();
    while (isOp("*") || isOp("/")) {
      const o = toks[k++].v; const y = parseUnary();
      if (o === "/" && y === 0) throw new RangeError("division by zero");
      x = fin(o === "*" ? x * y : x / y);
    }
    return x;
  }
  function parseUnary(): number {
    if (isOp("-")) { k++; return -parseUnary(); }
    if (isOp("+")) { k++; return parseUnary(); }
    return parsePower();
  }
  function parsePower(): number {
    const b = parsePrimary();
    if (isOp("^")) { k++; const e = parseUnary(); return fin(b ** e); }
    return b;
  }
  function parsePrimary(): number {
    const t = peek();
    if (!t) throw new SyntaxError("unexpected end");
    if (t.t === "num") { k++; return parseFloat(t.v); }
    if (t.t === "id") {
      k++;
      if (isOp("(")) {
        k++;
        const args: number[] = [];
        if (!isOp(")")) { args.push(parseExpr()); while (isOp(",")) { k++; args.push(parseExpr()); } }
        expect(")");
        if (!Object.hasOwn(FUNCS, t.v)) throw new ReferenceError(`unknown function ${t.v}`);
        const [lo, hi, f] = FUNCS[t.v];
        if (args.length < lo || args.length > hi) throw new TypeError(`${t.v} arity`);
        return fin(f(...args));
      }
      if (!Object.hasOwn(vars, t.v)) throw new ReferenceError(`unknown variable ${t.v}`);
      return vars[t.v];
    }
    if (isOp("(")) { k++; const x = parseExpr(); expect(")"); return x; }
    throw new SyntaxError(`unexpected '${t.v}' at ${t.p}`);
  }
  const r = parseExpr();
  if (k !== toks.length) throw new SyntaxError(`unexpected '${toks[k].v}' at ${toks[k].p}`);
  return r;
}
