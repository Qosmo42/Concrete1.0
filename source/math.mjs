import { Vector3, Quaternion, Matrix4, MathUtils } from 'three'

export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const Q = () => new Quaternion()
export const X = V(1),
  Y = V(0, 1),
  Z = V(0, 0, 1),
  Dn = V(0, -1)
export const { PI, sin, cos, abs, sqrt, pow, min, max, atan2, exp } = Math
export const D = PI / 180,
  clamp = MathUtils.clamp,
  mix = MathUtils.lerp
export const sat = (x) => clamp(x, 0, 1)
export const smooth = (a, b, x) => {
  const t = sat((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const bell = (x, width) => Math.exp(-(x * x) / (width * width))
export const dist = (a, b) => a.distanceTo(b)
export const add = (a, b, s = 1) => a.clone().addScaledVector(b, s)
export const sub = (a, b) => a.clone().sub(b)
export const mid = (a, b, p = 0.5) => a.clone().lerp(b, p)
export const cross = (a, b) => V().crossVectors(a, b)
export const rot = (a, q) => a.clone().applyQuaternion(q)
export const along = (a, q, x = 0, y = 0, z = 0) => V(x, y, z).applyQuaternion(q).add(a)
export const axis = (ax, deg) => Q().setFromAxisAngle(ax, deg * D)
export const rx = (a) => axis(X, a),
  ry = (a) => axis(Y, a),
  rz = (a) => axis(Z, a)
export const face = (bearing = 0, pitch = 0, bank = 0) =>
  ry(-bearing).multiply(rz(pitch)).multiply(rx(bank))
export const basis = (x, y, z) =>
  Q()
    .setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
    .normalize()
export function frameX(x, up = Y) {
  x = x.clone().normalize()
  const z = cross(x, up).normalize()
  return basis(x, cross(z, x), z)
}
export const wrap = (a, b) => ((a % b) + b) % b
export const projectOff = (v, n) => add(v, n, -v.dot(n))

export function curve(keys, t, softness = 0.1) {
  const last = keys.length - 1
  if (t <= keys[0][0]) return keys[0].slice(1)
  if (t >= keys[last][0]) return keys[last].slice(1)
  let i = 0
  while (t > keys[i + 1][0]) i++
  const a = keys[i],
    b = keys[i + 1],
    l = keys[max(0, i - 1)],
    r = keys[min(last, i + 2)]
  const h = b[0] - a[0],
    s = (t - a[0]) / h
  const tangent = (p, v, n, k) => {
    if (p === v || n === v) return 0
    const h1 = v[0] - p[0],
      h2 = n[0] - v[0],
      d0 = (v[k] - p[k]) / h1,
      d1 = (n[k] - v[k]) / h2
    if (d0 * d1 <= 0) return 0
    const harmonic = (3 * h1 + 3 * h2) / ((2 * h2 + h1) / d0 + (h2 + 2 * h1) / d1)
    const central = (d0 * h2 + d1 * h1) / (h1 + h2)
    return Math.sign(d0) * min(2.65 * min(abs(d0), abs(d1)), abs(mix(harmonic, central, softness)))
  }
  const out = []
  for (let k = 1; k < a.length; k++) {
    const m = tangent(l, a, b, k),
      n = tangent(a, b, r, k)
    out.push(a[k] + s * (h * m + s * ((3 - 2 * s) * (b[k] - a[k]) - h * ((2 - s) * m + (1 - s) * n))))
  }
  return out
}
export function validateTrack(keys, name) {
  if (!keys?.length) throw new Error(name + ': empty curve')
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    if ((i && k[0] <= keys[i - 1][0]) || k.length !== keys[0].length || !k.every(Number.isFinite))
      throw new Error(name + ' key ' + i + ' at ' + k[0] + ' malformed')
  }
}
export const shifted = (key, n, delta) => key.map((v, i) => (i === n ? v + delta : v))
export const deg = (x) => x / D
