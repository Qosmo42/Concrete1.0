// v11 Ilmova Board: subject kits. Each kit returns ordinary board operations (stroke, shape,
// text), so it syncs live, undoes, exports and is validated by the server like any drawing.
// Coordinates are in board space (1600 x 1000), around a centre (cx, cy).

// ------------------------------------------------------------------ safe expression parser
// Recursive descent, no eval: numbers, x, pi, e, + - * / ^, parentheses, implicit products
// (2x, 3(x+1), x sin(x)) and the usual functions.
const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10,
  sqrt: Math.sqrt, abs: Math.abs, arctan: Math.atan, atan: Math.atan,
}

export function compileExpression(src) {
  const s = String(src || '').toLowerCase().replace(/\s+/g, '').replace(/,/g, '.').replace(/[×·]/g, '*').replace(/−/g, '-').replace(/²/g, '^2').replace(/³/g, '^3')
  if (!s || s.length > 120) throw new Error('Expression vide ou trop longue.')
  let i = 0
  const peek = () => s[i]
  const eat = (c) => { if (s[i] === c) { i++; return true } return false }
  const startsFactor = () => i < s.length && /[0-9.a-z(]/.test(s[i])

  function expr() {
    let node = term()
    for (;;) {
      if (eat('+')) { const a = node; const b = term(); node = (x) => a(x) + b(x) }
      else if (eat('-')) { const a = node; const b = term(); node = (x) => a(x) - b(x) }
      else return node
    }
  }
  function term() {
    let node = unary()
    for (;;) {
      if (eat('*')) { const a = node; const b = unary(); node = (x) => a(x) * b(x) }
      else if (eat('/')) { const a = node; const b = unary(); node = (x) => a(x) / b(x) }
      else if (startsFactor()) { const a = node; const b = power(); node = (x) => a(x) * b(x) }   // implicit product
      else return node
    }
  }
  function unary() {
    if (eat('-')) { const a = unary(); return (x) => -a(x) }
    if (eat('+')) return unary()
    return power()
  }
  function power() {
    const base = atom()
    if (eat('^')) { const ex = unary(); return (x) => base(x) ** ex(x) }
    return base
  }
  function atom() {
    if (eat('(')) { const e = expr(); if (!eat(')')) throw new Error('Parenthèse non fermée.'); return e }
    const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i))
    if (num) { i += num[0].length; const v = Number(num[0]); return () => v }
    const word = /^[a-z]+/.exec(s.slice(i))
    if (word) {
      const w = word[0]
      const fn = Object.keys(FUNCS).sort((a, b) => b.length - a.length).find((f) => w.startsWith(f) && s[i + f.length] === '(')
      if (fn) { i += fn.length; const arg = atom(); return (x) => FUNCS[fn](arg(x)) }
      if (w.startsWith('pi')) { i += 2; return () => Math.PI }
      if (w[0] === 'x') { i += 1; return (x) => x }
      if (w[0] === 'e') { i += 1; return () => Math.E }
      throw new Error(`Inconnu : « ${w} ». Utilisez x, pi, e, sin, cos, tan, exp, ln, log, sqrt, abs.`)
    }
    throw new Error(peek() ? `Caractère inattendu : « ${peek()} ».` : 'Expression incomplète.')
  }
  const f = expr()
  if (i < s.length) throw new Error(`Caractère inattendu : « ${s[i]} ».`)
  return f
}

// ------------------------------------------------------------------ building blocks
const T = (x, y, text, color, size = 26) => ['text', { x: Math.round(x), y: Math.round(y), text, color, size }]
const S = (shape, x1, y1, x2, y2, color, size = 3, fill = '') => ['shape', { shape, x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), color, size, fill }]
const P = (points, color, size = 3) => ['stroke', { tool: 'pen', color, size, points: points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]) }]
const box = (x, y, w, h, label, color, size = 24) => [S('rect', x, y, x + w, y + h, color, 3), T(x + 14, y + h / 2 - size / 2, label, color, size)]

/** Axes with ticks. Returns ops and a mapping from maths coordinates to the board. */
function axes(cx, cy, color, { xmin = -5, xmax = 5, ymin = -4, ymax = 4, w = 760, h = 520, xl = 'x', yl = 'y', origin = true } = {}) {
  const left = cx - w / 2; const top = cy - h / 2
  const X = (x) => left + ((x - xmin) / (xmax - xmin)) * w
  const Y = (y) => top + ((ymax - y) / (ymax - ymin)) * h
  const ox = X(Math.min(Math.max(0, xmin), xmax)); const oy = Y(Math.min(Math.max(0, ymin), ymax))
  const ops = [S('arrow', left - 10, oy, left + w + 30, oy, color, 3), S('arrow', ox, top + h + 10, ox, top - 30, color, 3),
    T(left + w + 34, oy - 14, xl, color, 26), T(ox + 10, top - 46, yl, color, 26)]
  const stepX = Math.max(1, Math.round((xmax - xmin) / 10)); const stepY = Math.max(1, Math.round((ymax - ymin) / 8))
  for (let x = Math.ceil(xmin); x <= xmax; x += stepX) {
    if (x === 0) continue
    ops.push(S('line', X(x), oy - 6, X(x), oy + 6, color, 2))
    if (x === 1 || x === xmax || x === Math.ceil(xmin)) ops.push(T(X(x) - 8, oy + 10, String(x), color, 18))
  }
  for (let y = Math.ceil(ymin); y <= ymax; y += stepY) {
    if (y === 0) continue
    ops.push(S('line', ox - 6, Y(y), ox + 6, Y(y), color, 2))
    if (y === 1 || y === ymax || y === Math.ceil(ymin)) ops.push(T(ox - 30, Y(y) - 10, String(y), color, 18))
  }
  if (origin) ops.push(T(ox - 24, oy + 6, 'O', color, 20))
  return { ops, X, Y, left, top, w, h }
}

/** Samples f on [xmin, xmax]; splits the curve where it leaves the window or jumps. */
export function plotFunction(cx, cy, color, expression, opts = {}) {
  const f = compileExpression(expression)
  const a = axes(cx, cy, ink, opts)
  const { xmin = -5, xmax = 5, ymin = -4, ymax = 4 } = opts
  const curves = []; let cur = []
  const N = 600
  for (let k = 0; k <= N; k++) {
    const x = xmin + ((xmax - xmin) * k) / N
    let y
    try { y = f(x) } catch { y = NaN }
    const ok = Number.isFinite(y) && y >= ymin - 0.5 && y <= ymax + 0.5
    if (ok && cur.length && Math.abs(y - cur[cur.length - 1][2]) > (ymax - ymin) * 0.6) { curves.push(cur); cur = [] }
    if (ok) cur.push([a.X(x), a.Y(Math.min(Math.max(y, ymin - 0.5), ymax + 0.5)), y])
    else if (cur.length) { curves.push(cur); cur = [] }
  }
  if (cur.length) curves.push(cur)
  if (!curves.some((c) => c.length > 1)) throw new Error('La courbe ne passe pas dans la fenêtre choisie.')
  return [...a.ops, ...curves.filter((c) => c.length > 1).map((c) => P(c.map(([x, y]) => [x, y]), color, 4)),
    T(a.left + 10, a.top - 6, `y = ${expression}`, color, 24)]
}

// ------------------------------------------------------------------ kits
let ink = '#0f172a'        // set per call: dark text on light pages, light text on the slate page
const KITS = {
  math: {
    label: 'Mathématiques',
    items: [
      { id: 'repere', label: 'Repère orthonormé', make: (cx, cy, c) => axes(cx, cy, c).ops },
      { id: 'variations', label: 'Tableau de variations', make: (cx, cy, c) => {
        const x = cx - 380; const y = cy - 120
        return [S('rect', x, y, x + 760, y + 240, c, 3), S('line', x, y + 60, x + 760, y + 60, c, 2), S('line', x, y + 120, x + 760, y + 120, c, 2),
          S('line', x + 120, y, x + 120, y + 240, c, 2), T(x + 40, y + 16, 'x', c, 26), T(x + 22, y + 76, "f'(x)", c, 24), T(x + 26, y + 166, 'f(x)', c, 24),
          T(x + 140, y + 16, '−∞', c, 24), T(x + 700, y + 16, '+∞', c, 24), S('arrow', x + 170, y + 210, x + 400, y + 140, c, 3), S('arrow', x + 460, y + 140, x + 690, y + 210, c, 3)]
      } },
      { id: 'fraction', label: 'Fraction a/b', make: (cx, cy, c) => [T(cx - 20, cy - 52, 'a', c, 40), S('line', cx - 50, cy, cx + 50, cy, c, 3), T(cx - 20, cy + 10, 'b', c, 40)] },
      { id: 'integrale', label: 'Intégrale', make: (cx, cy, c) => [T(cx - 160, cy - 40, '∫ₐᵇ f(x) dx = [F(x)]ₐᵇ = F(b) − F(a)', c, 34)] },
      { id: 'derivee', label: 'Dérivée (définition)', make: (cx, cy, c) => [T(cx - 220, cy - 40, "f'(a) = lim₍ₕ→₀₎ ( f(a+h) − f(a) ) / h", c, 34)] },
      { id: 'triangle', label: 'Triangle ABC', make: (cx, cy, c) => [S('triangle', cx - 200, cy - 160, cx + 200, cy + 140, c, 3),
        T(cx - 10, cy - 200, 'A', c, 30), T(cx + 210, cy + 130, 'C', c, 30), T(cx - 236, cy + 130, 'B', c, 30)] },
      { id: 'cercle', label: 'Cercle de centre O', make: (cx, cy, c) => [S('circle', cx - 160, cy - 160, cx + 160, cy + 160, c, 3),
        S('ellipse', cx - 4, cy - 4, cx + 4, cy + 4, c, 3, c), T(cx + 8, cy + 4, 'O', c, 26), S('line', cx, cy, cx + 160, cy, c, 2), T(cx + 70, cy - 34, 'r', c, 26)] },
      { id: 'symboles', label: 'Symboles', make: (cx, cy, c) => [T(cx - 300, cy - 20, '∞  π  √  ∑  ∏  ∫  ≤  ≥  ≠  ≈  ∈  ∉  ℝ  ℕ  ℤ  ℂ  ⇒  ⇔  ∀  ∃', c, 32)] },
    ],
  },
  pc: {
    label: 'Physique-Chimie',
    items: [
      { id: 'vecteur', label: 'Vecteur force', make: (cx, cy, c) => [S('ellipse', cx - 5, cy - 5, cx + 5, cy + 5, c, 3, c), S('arrow', cx, cy, cx + 220, cy - 120, c, 4), T(cx + 200, cy - 170, 'F⃗', c, 34), T(cx - 30, cy + 10, 'G', c, 24)] },
      { id: 'plan', label: 'Plan incliné + forces', make: (cx, cy, c) => {
        const ax = cx - 320; const ay = cy + 160; const bx = cx + 320; const by = cy + 160; const tx = cx + 320; const ty = cy - 160
        const m = [cx + 20, cy - 10]
        return [S('line', ax, ay, bx, by, ink, 3), S('line', bx, by, tx, ty, ink, 3), S('line', ax, ay, tx, ty, ink, 3), T(ax + 90, ay - 40, 'α', ink, 26),
          S('rect', m[0] - 40, m[1] - 40, m[0] + 40, m[1] + 40, c, 3), S('arrow', m[0], m[1], m[0], m[1] + 180, '#dc2626', 4), T(m[0] + 10, m[1] + 160, 'P⃗', '#dc2626', 28),
          S('arrow', m[0], m[1], m[0] - 90, m[1] - 170, '#16a34a', 4), T(m[0] - 130, m[1] - 200, 'R⃗', '#16a34a', 28)]
      } },
      { id: 'rc', label: 'Circuit RC série', make: (cx, cy, c) => {
        const l = cx - 300; const r = cx + 300; const t = cy - 160; const b = cy + 160
        return [S('line', l, t, cx - 80, t, c, 3), S('rect', cx - 80, t - 24, cx + 80, t + 24, c, 3), T(cx - 10, t - 64, 'R', c, 28), S('line', cx + 80, t, r, t, c, 3),
          S('line', r, t, r, cy - 14, c, 3), S('line', r - 40, cy - 14, r + 40, cy - 14, c, 5), S('line', r - 40, cy + 14, r + 40, cy + 14, c, 5), T(r + 52, cy - 16, 'C', c, 28), S('line', r, cy + 14, r, b, c, 3),
          S('line', r, b, l, b, c, 3), S('line', l, b, l, cy + 20, c, 3), S('line', l - 46, cy + 20, l + 46, cy + 20, c, 3), S('line', l - 24, cy - 10, l + 24, cy - 10, c, 6), S('line', l, cy - 10, l, t, c, 3),
          T(l - 100, cy - 20, 'E', c, 28), S('arrow', r + 120, cy + 120, r + 120, cy - 120, '#2563eb', 3), T(r + 132, cy - 20, 'uC', '#2563eb', 26), S('arrow', cx - 60, t + 50, cx + 60, t + 50, '#dc2626', 3), T(cx - 6, t + 58, 'i', '#dc2626', 24)]
      } },
      { id: 'rlc', label: 'Circuit RLC série', make: (cx, cy, c) => {
        const l = cx - 340; const r = cx + 340; const t = cy - 150; const b = cy + 150
        const coil = []; for (let k = 0; k <= 4; k++) coil.push(['ellipse', r - 30, cy - 90 + k * 36, r + 30, cy - 54 + k * 36])
        return [S('line', l, t, cx - 70, t, c, 3), S('rect', cx - 70, t - 22, cx + 70, t + 22, c, 3), T(cx - 10, t - 62, 'R', c, 28), S('line', cx + 70, t, r, t, c, 3),
          S('line', r, t, r, cy - 90, c, 3), ...coil.map(([sh, x1, y1, x2, y2]) => S(sh, x1, y1, x2, y2, c, 3)), T(r + 46, cy - 16, 'L', c, 28), S('line', r, cy + 90, r, b, c, 3),
          S('line', r, b, cx + 14, b, c, 3), S('line', cx + 14, b - 40, cx + 14, b + 40, c, 5), S('line', cx - 14, b - 40, cx - 14, b + 40, c, 5), T(cx - 12, b + 48, 'C', c, 28),
          S('line', cx - 14, b, l, b, c, 3), S('line', l, b, l, t, c, 3), T(l - 70, cy - 16, 'K', c, 28)]
      } },
      { id: 'charge', label: 'Courbe de charge uC(t)', make: (cx, cy, c) => {
        const a = axes(cx, cy, ink, { xmin: 0, xmax: 5, ymin: 0, ymax: 1.2, xl: 't', yl: 'uC', origin: false })
        const pts = []; for (let k = 0; k <= 120; k++) { const x = (5 * k) / 120; pts.push([a.X(x), a.Y(1 - Math.exp(-x))]) }
        return [...a.ops, P(pts, c, 4), S('line', a.X(0), a.Y(1), a.X(5), a.Y(1), '#94a3b8', 2), T(a.X(5) - 40, a.Y(1) - 34, 'E', ink, 22),
          S('line', a.X(0), a.Y(0), a.X(1), a.Y(1), '#dc2626', 2), T(a.X(1) - 6, a.Y(0) + 12, 'τ', '#dc2626', 24)]
      } },
      { id: 'onde', label: 'Onde sinusoïdale', make: (cx, cy, c) => {
        const a = axes(cx, cy, ink, { xmin: 0, xmax: 4, ymin: -1.4, ymax: 1.4, xl: 'x', yl: 'y', origin: false })
        const pts = []; for (let k = 0; k <= 200; k++) { const x = (4 * k) / 200; pts.push([a.X(x), a.Y(Math.sin(2 * Math.PI * x / 2))]) }
        return [...a.ops, P(pts, c, 4), S('line', a.X(0.5), a.Y(1.2), a.X(2.5), a.Y(1.2), '#dc2626', 2), T(a.X(1.4), a.Y(1.2) - 34, 'λ', '#dc2626', 26)]
      } },
      { id: 'formules', label: 'Formules utiles', make: (cx, cy, c) => [
        T(cx - 300, cy - 110, 'τ = R·C        T₀ = 2π√(L·C)', c, 30), T(cx - 300, cy - 50, 'ΣF⃗ = m·a⃗        v = λ / T', c, 30),
        T(cx - 300, cy + 10, 'Eₑ = ½·C·u²        Eₘ = ½·L·i²', c, 30), T(cx - 300, cy + 70, 'pH = −log[H₃O⁺]        n = C·V', c, 30)] },
    ],
  },
  svt: {
    label: 'SVT',
    items: [
      { id: 'cellule', label: 'Cellule (schéma)', make: (cx, cy, c) => [S('ellipse', cx - 300, cy - 190, cx + 300, cy + 190, c, 4),
        S('ellipse', cx - 90, cy - 80, cx + 70, cy + 70, '#7c3aed', 3, '#c4b5fd'), S('ellipse', cx - 30, cy - 25, cx + 10, cy + 15, '#7c3aed', 3, '#7c3aed'),
        S('ellipse', cx + 140, cy - 60, cx + 240, cy - 10, '#ea580c', 3, '#fdba74'), S('ellipse', cx - 250, cy + 40, cx - 170, cy + 90, '#ea580c', 3, '#fdba74'),
        S('line', cx + 300, cy - 150, cx + 420, cy - 200, ink, 2), T(cx + 426, cy - 214, 'Membrane plasmique', ink, 22),
        S('line', cx + 60, cy - 60, cx + 420, cy - 100, ink, 2), T(cx + 426, cy - 114, 'Noyau', ink, 22),
        S('line', cx + 240, cy - 36, cx + 420, cy, ink, 2), T(cx + 426, cy - 14, 'Mitochondrie', ink, 22),
        S('line', cx + 100, cy + 120, cx + 420, cy + 100, ink, 2), T(cx + 426, cy + 86, 'Cytoplasme', ink, 22)] },
      { id: 'adn', label: 'Double hélice d’ADN', make: (cx, cy, c) => {
        const a = []; const b = []; const rungs = []
        for (let k = 0; k <= 160; k++) { const x = cx - 400 + k * 5; const ph = (k / 160) * 4 * Math.PI; a.push([x, cy + 90 * Math.sin(ph)]); b.push([x, cy - 90 * Math.sin(ph)]) }
        for (let k = 6; k < 160; k += 10) { const x = cx - 400 + k * 5; const ph = (k / 160) * 4 * Math.PI; rungs.push(S('line', x, cy + 86 * Math.sin(ph), x, cy - 86 * Math.sin(ph), '#94a3b8', 3)) }
        return [...rungs, P(a, c, 5), P(b, '#dc2626', 5), T(cx - 400, cy - 150, 'Brin 1 (5′→3′)', c, 22), T(cx + 220, cy + 120, 'Brin 2 (3′→5′)', '#dc2626', 22), T(cx - 120, cy + 150, 'A–T   G≡C', ink, 24)]
      } },
      { id: 'echiquier', label: 'Échiquier de croisement 2×2', make: (cx, cy, c) => {
        const x = cx - 240; const y = cy - 200; const s = 160
        const ops = [T(x - 4, y - 40, '♂ \\ ♀', c, 24)]
        for (let i = 0; i <= 3; i++) { ops.push(S('line', x, y + i * s, x + 3 * s, y + i * s, c, 2)); ops.push(S('line', x + i * s, y, x + i * s, y + 3 * s, c, 2)) }
        ops.push(T(x + s + 50, y + 60, 'γ₁', c, 26), T(x + 2 * s + 50, y + 60, 'γ₂', c, 26), T(x + 50, y + s + 60, 'γ₃', c, 26), T(x + 50, y + 2 * s + 60, 'γ₄', c, 26))
        return ops
      } },
      { id: 'flux', label: 'Schéma fonctionnel (étapes)', make: (cx, cy, c) => {
        const labels = ['Stimulus', 'Récepteur', 'Message nerveux', 'Effecteur', 'Réponse']
        const w = 230; const gap = 60; const x0 = cx - (3 * w + 2 * gap) / 2
        const at = (i) => ({ x: x0 + (i % 3) * (w + gap), y: cy - 120 + Math.floor(i / 3) * 170 })
        const ops = []
        labels.forEach((l, i) => { const p = at(i); ops.push(...box(p.x, p.y, w, 80, l, c, 22)) })
        for (let i = 0; i < labels.length - 1; i++) {
          const p = at(i); const q = at(i + 1)
          if (Math.floor(i / 3) === Math.floor((i + 1) / 3)) ops.push(S('arrow', p.x + w, p.y + 40, q.x, q.y + 40, ink, 3))
          else ops.push(S('arrow', p.x + w / 2, p.y + 80, q.x + w / 2, q.y, ink, 3))
        }
        return ops
      } },
      { id: 'pedigree', label: 'Arbre généalogique (symboles)', make: (cx, cy, c) => [
        S('rect', cx - 200, cy - 180, cx - 140, cy - 120, c, 3), S('circle', cx + 140, cy - 180, cx + 200, cy - 120, c, 3), S('line', cx - 140, cy - 150, cx + 140, cy - 150, c, 3),
        S('line', cx, cy - 150, cx, cy - 60, c, 3), S('line', cx - 170, cy - 60, cx + 170, cy - 60, c, 3),
        S('line', cx - 170, cy - 60, cx - 170, cy, c, 3), S('rect', cx - 200, cy, cx - 140, cy + 60, c, 3, c), S('line', cx + 170, cy - 60, cx + 170, cy, c, 3), S('circle', cx + 140, cy, cx + 200, cy + 60, c, 3),
        T(cx - 300, cy + 110, '□ homme   ○ femme   ■ ● atteint(e)', ink, 22)] },
    ],
  },
  philo: {
    label: 'Philosophie',
    items: [
      { id: 'carte', label: 'Carte conceptuelle', make: (cx, cy, c) => {
        const ops = [S('ellipse', cx - 150, cy - 50, cx + 150, cy + 50, c, 4, '#ede9fe'), T(cx - 70, cy - 14, 'Notion', c, 28)]
        const spots = [[-430, -220], [230, -220], [-430, 170], [230, 170]]
        const names = ['Définition', 'Thèse / auteur', 'Exemple', 'Limite / objection']
        spots.forEach(([dx, dy], i) => { ops.push(...box(cx + dx, cy + dy, 220, 70, names[i], '#334155', 22)); ops.push(S('line', cx + (dx < 0 ? -120 : 120), cy + (dy < 0 ? -40 : 40), cx + dx + 110, cy + dy + (dy < 0 ? 70 : 0), '#94a3b8', 3)) })
        return ops
      } },
      { id: 'argument', label: 'Structure argumentative', make: (cx, cy, c) => {
        const steps = [['Thèse', c], ['Argument 1', '#2563eb'], ['Argument 2', '#2563eb'], ['Objection', '#dc2626'], ['Réponse / dépassement', '#16a34a'], ['Conclusion', c]]
        const ops = []; const x = cx - 180; let y = cy - 300
        steps.forEach(([label, col], i) => { ops.push(...box(x, y, 360, 66, label, col, 24)); if (i < steps.length - 1) ops.push(S('arrow', cx, y + 66, cx, y + 100, '#64748b', 3)); y += 100 })
        return ops
      } },
      { id: 'comparaison', label: 'Tableau comparatif', make: (cx, cy, c) => {
        const x = cx - 420; const y = cy - 200
        const ops = [S('rect', x, y, x + 840, y + 400, c, 3), S('line', x + 420, y, x + 420, y + 400, c, 3), S('line', x, y + 70, x + 840, y + 70, c, 3),
          T(x + 120, y + 20, 'Position A (auteur)', c, 24), T(x + 540, y + 20, 'Position B (auteur)', c, 24)]
        for (let k = 1; k <= 3; k++) ops.push(S('line', x, y + 70 + k * 82, x + 840, y + 70 + k * 82, '#cbd5e1', 2))
        return ops
      } },
      { id: 'dissertation', label: 'Plan de dissertation', make: (cx, cy, c) => [
        T(cx - 380, cy - 260, 'Introduction : amorce → problématique → annonce du plan', c, 26),
        T(cx - 380, cy - 170, 'I. Thèse : …', '#2563eb', 26), T(cx - 340, cy - 125, '→ argument, référence, exemple', '#64748b', 22),
        T(cx - 380, cy - 60, 'II. Antithèse : …', '#dc2626', 26), T(cx - 340, cy - 15, '→ argument, référence, exemple', '#64748b', 22),
        T(cx - 380, cy + 50, 'III. Dépassement / synthèse : …', '#16a34a', 26), T(cx - 340, cy + 95, '→ argument, référence, exemple', '#64748b', 22),
        T(cx - 380, cy + 170, 'Conclusion : réponse argumentée à la problématique', c, 26)] },
    ],
  },
  anglais: {
    label: 'Anglais',
    items: [
      { id: 'phrase', label: 'Sentence structure', make: (cx, cy, c) => {
        const parts = [['Subject', '#2563eb'], ['Verb', '#dc2626'], ['Object', '#16a34a'], ['Complement', '#7c3aed']]
        const ops = []; const w = 200; let x = cx - (parts.length * (w + 20)) / 2
        parts.forEach(([p, col]) => { ops.push(...box(x, cy - 40, w, 80, p, col, 24)); x += w + 20 })
        ops.push(T(cx - 330, cy + 80, 'e.g. She | has written | a letter | to her teacher.', ink, 26))
        return ops
      } },
      { id: 'temps', label: 'Tense timeline', make: (cx, cy, c) => [S('arrow', cx - 450, cy, cx + 450, cy, ink, 4),
        S('line', cx, cy - 30, cx, cy + 30, '#dc2626', 4), T(cx - 24, cy + 40, 'NOW', '#dc2626', 24),
        T(cx - 420, cy - 60, 'Past simple', c, 24), T(cx + 220, cy - 60, 'Future (will / going to)', c, 24),
        S('arrow', cx - 260, cy - 90, cx - 10, cy - 90, '#16a34a', 3), T(cx - 280, cy - 140, 'Present perfect', '#16a34a', 24)] },
      { id: 'vocab', label: 'Vocabulary grid', make: (cx, cy, c) => {
        const x = cx - 450; const y = cy - 180
        const ops = [S('rect', x, y, x + 900, y + 360, c, 3), S('line', x, y + 60, x + 900, y + 60, c, 3), S('line', x + 220, y, x + 220, y + 360, c, 2), S('line', x + 560, y, x + 560, y + 360, c, 2),
          T(x + 60, y + 16, 'Word', c, 24), T(x + 320, y + 16, 'Meaning', c, 24), T(x + 660, y + 16, 'Example', c, 24)]
        for (let k = 1; k <= 3; k++) ops.push(S('line', x, y + 60 + k * 75, x + 900, y + 60 + k * 75, '#cbd5e1', 2))
        return ops
      } },
      { id: 'correction', label: 'Correction template', make: (cx, cy) => [
        T(cx - 380, cy - 80, '✗  If I would have time, I will come.', '#dc2626', 28),
        T(cx - 380, cy - 20, '✓  If I had time, I would come.', '#16a34a', 28),
        T(cx - 380, cy + 40, 'Rule: second conditional → if + past simple, would + base verb', ink, 22)] },
      { id: 'essay', label: 'Essay outline', make: (cx, cy, c) => [
        T(cx - 360, cy - 200, 'Introduction (hook + thesis)', c, 26), T(cx - 360, cy - 120, 'Body 1: topic sentence → support → example', '#2563eb', 24),
        T(cx - 360, cy - 50, 'Body 2: topic sentence → support → example', '#2563eb', 24), T(cx - 360, cy + 20, 'Counter-argument + rebuttal', '#dc2626', 24),
        T(cx - 360, cy + 100, 'Conclusion (restate thesis + final thought)', c, 26),
        T(cx - 360, cy + 170, 'Linkers: Firstly, Moreover, However, Therefore, In conclusion', '#64748b', 22)] },
    ],
  },
}

export const KIT_SUBJECTS = Object.entries(KITS).map(([slug, k]) => ({ slug, label: k.label, items: k.items }))

/** Ops for a kit, clamped to the board area accepted by the server. */
export function kitOps(subject, id, cx, cy, color, { dark = false } = {}) {
  const item = KITS[subject]?.items.find((x) => x.id === id)
  if (!item) return []
  setInk(dark)
  return item.make(cx, cy, !dark && color === '#f8fafc' ? ink : color)
}

/** Function plot for the current page (same colour rules as the kits). */
export function plotOps(expression, cx, cy, color, opts = {}, { dark = false } = {}) {
  setInk(dark)
  return plotFunction(cx, cy, !dark && color === '#f8fafc' ? ink : color, expression, opts)
}

function setInk(dark) { ink = dark ? '#e2e8f0' : '#0f172a' }
