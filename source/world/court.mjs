import * as T from 'three'
import { mason } from './masonry.mjs'
import { V, X, Y, Z, add, sub, cross, mix, mid, D, PI, cos, sin, smooth } from '../math.mjs'
import { weather } from './patina.mjs'

function roundel(m) {
  const { set, r, tau, slab, fan, block, lathe, torus, tube } = m
  const marble = [0x676663, 0x585858, 0x79746c, 0x606365, 0x565451, 0x75716b]
  for (let i = -9; i <= 9; i++)
    for (let j = -9; j <= 7; j++) {
      const x = (i + 0.5 * (j % 2)) * 0.748,
        z = j * 0.67
      if (Math.hypot(x, z) < 2.25) continue
      const c = marble[(r() * marble.length) | 0]
      set('floor', c, 0.57 + 0.29 * r())
      block(x, -0.088 + r() * 0.012, z, 0.741, 0.23, 0.663, 0.014, 0, 0.014)
    }
  set('floor', 0x201d1a)
  block(0, -0.145, 0, 17, 0.2, 16)
  lathe(
    0,
    0,
    0,
    [
      [-0.15, 2.871, 0.22],
      [-0.044, 2.871, 0.33],
      [-0.041, 0.001, 0.33],
    ],
    80,
  )
  const rings = [
    [0.001, 0.429, 5, 5, 1.03],
    [0.434, 0.974, 12, 3, 0.944],
    [0.98, 1.465, 17, 3, 1.02],
    [1.472, 1.637, 25, 2, 0.84],
    [1.645, 2.109, 28, 2, 0.88],
    [2.119, 2.279, 34, 2, 0.73],
    [2.288, 2.736, 39, 2, 0.81],
    [2.742, 2.887, 47, 2, 0.74],
  ]
  for (let j = 0; j < rings.length; j++) {
    const [inside, outside, n, detail, k] = rings[j],
      t = r() * 0.19
    for (let i = 0; i < n; i++) {
      const a = t + (tau * i) / n,
        b = t + (tau * (i + 1)) / n
      const bevel = 0.007 + 0.006 * r(),
        gap = 0.0028 / outside
      const edge = j >= 6
      const y = -0.004 - 0.003 * r() - (edge ? 0.004 + r() * 0.01 : 0)
      set('floor', marble[(r() * marble.length) | 0], (0.77 + 0.29 * r()) * k)
      if (r() > 0.81 && j !== 0) {
        const midA = mix(a, b, 0.35 + 0.31 * r()),
          split = 0.0024 / outside
        fan(0, y, 0, inside, outside, a + gap, midA - split, 2, 0.143, bevel, 0.008)
        fan(0, y - 0.003, 0, inside, outside, midA + split, b - gap, 2, 0.143, bevel, 0.011)
      } else fan(0, y, 0, inside, outside, a + gap, b - gap, detail, 0.148, bevel, 0.009)
    }
  }
  const copper = 0x987145,
    dim = 0x654830
  for (const rad of [0.426, 0.445, 1.473, 1.495, 1.614, 1.633, 2.122, 2.141, 2.239, 2.717, 2.841]) {
    set('brass', rad > 1.7 ? dim : copper, 0.93)
    torus(0, -0.006, 0, rad, rad === 1.473 || rad === 2.841 ? 0.011 : 0.007, Math.ceil(24 + rad * 41), 5)
  }
  set('brass', dim, 0.626)
  for (let i = 0; i < 72; i++) {
    if (i % 5 !== 2 && r() < 0.063) continue
    const a = (tau * i) / 72,
      b = (tau * (i + 0.5)) / 72
    const square = [
      [1.508, -0.049],
      [1.606, -0.049],
      [1.606, 0.049],
      [1.508, 0.049],
      [1.508, -0.049],
    ]
    tube(
      square.map(([x, z]) => [x * cos(b) - z * sin(b), -0.003, x * sin(b) + z * cos(b)]),
      0.0057,
      5,
    )
    const d = i % 6 === 0 ? 2.1 : 2.153
    tube(
      [
        [d * cos(a), -0.003, d * sin(a)],
        [2.216 * cos(a), -0.003, 2.216 * sin(a)],
      ],
      i % 6 === 0 ? 0.012 : 0.0051,
      5,
    )
  }
  set('brass', copper, 0.751)
  for (let j = 0; j < 12; j++) {
    const a = (tau * j) / 12,
      s = cos(a),
      c = sin(a)
    const point = (d, x = 0) => [s * d - x * c, c * d + x * s]
    const k = j % 3 === 0 ? 0.91 : 0.65
    slab(
      [point(0.267, -0.05), point(0.367, -0.05), point(0.367, 0.05), point(0.267, 0.05)],
      -0.002,
      0.022,
      0.003,
      0.001,
    )
    slab(
      [point(0.468, -0.018), point(k, -0.009), point(k, 0.009), point(0.468, 0.018)],
      -0.002,
      0.022,
      0.003,
      0.001,
    )
    for (const sign of [-1, 1]) {
      const points = Array.from({ length: 12 }, (_, i) => {
        const u = i / 11,
          [x, z] = point(0.54 + u * 0.76, sign * (0.063 + 0.026 * sin(u * PI * 3)) * sin(PI * u))
        return [x, -0.004, z]
      })
      tube(points, 0.0046, 4)
    }
    const p = point(2.19)
    lathe(
      p[0],
      -0.01,
      p[1],
      [
        [0, 0.057],
        [0.011, 0.046],
        [0.016, 0.032],
        [0.016, 0],
      ],
      8,
    )
    const q = point(1.544)
    lathe(
      q[0],
      -0.01,
      q[1],
      [
        [0, 0.04],
        [0.009, 0.04],
        [0.012, 0.025],
        [0.013, 0],
      ],
      7,
    )
  }
  lathe(
    0,
    0,
    0,
    [
      [-0.03, 0.18],
      [-0.002, 0.157],
      [0.003, 0.111],
      [-0.002, 0],
    ],
    24,
  )
}

function belfry(m, x, y, z, scale, height, cap = false) {
  const { r, set, block, lathe, torus, rock, tau } = m
  const s = scale
  const tier = (a, w, h, b = 0.025, c = 0x575453) => {
    set('stone', c, 0.69 + 0.26 * r())
    block(x, y + a * s, z, w * s, h * s, w * s, b * s, 0.045, 0.011)
  }
  tier(0.061, 1.138, 0.241)
  tier(0.205, 1.045, 0.164)
  tier(0.267, 0.956, 0.087, 0.014, 0x383537)
  tier(0.347, 1.019, 0.106)
  const rings = [
    [0.34, 0.467],
    [0.41, 0.426],
    [0.45, 0.373],
    [0.49, 0.376],
    [0.51, 0.409],
    [0.555, 0.412],
    [0.587, 0.344],
    [0.65, 0.336],
    [0.69, 0.388],
    [0.72, 0.393],
    [0.769, 0.351],
    [0.82, 0.317],
    [0.97, 0.323],
    [height - 0.077, 0.292],
    [height, 0.263],
    [height, 0.005],
  ]
  set('stone', 0x524d48)
  lathe(
    x,
    y,
    z,
    rings.map(([a, b], i) => [
      a * s,
      b * s,
      i === 3 || i === 6 ? 0.71 : 1,
      i === 12 || i === 13 ? 0.022 : 0,
    ]),
    32,
    0.01,
  )
  set('brass', 0xb7905e)
  for (const h of [0.434, 0.542, 0.738, 0.838])
    torus(
      x,
      y + h * s,
      z,
      (h === 0.542 ? 0.412 : h === 0.738 ? 0.38 : h === 0.434 ? 0.398 : 0.322) * s,
      0.014 * s,
      23,
    )
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8
    const at = (d) => [x + d * s * cos(a), z + d * s * sin(a)]
    const [p, q] = at(0.323)
    set('stone', j % 2 ? 0x443f40 : 0x726759)
    lathe(
      p,
      y,
      q,
      [
        [0.724, 0.061],
        [0.86, 0.076],
        [0.923, 0.048],
        [height - 0.075, 0.039],
        [height, 0.021],
        [height, 0.001],
      ].map(([a, b]) => [a * s, b * s]),
      7,
      0.004,
    )
    set('brass', 0x8f713a)
    const [cx, cz] = at(0.367)
    rock(cx, y + 0.797 * s, cz, 0.028 * s, 0.028 * s, 0.056 * s, a, 0)
  }
  if (cap) {
    tier(height + 0.045, 1.031, 0.131)
    tier(height + 0.137, 1.177, 0.14)
  } else {
    for (let j = 0; j < 23; j++) {
      const a = r() * tau,
        w = r() * 0.307 * s
      set('stone', 0x58534e)
      rock(
        x + w * cos(a),
        y + height * s,
        z + w * sin(a),
        s * (0.056 + r() * 0.111),
        s * 0.085,
        s * r() * 0.141,
      )
    }
  }
}

function architecture(m) {
  const { r, set, block, lathe } = m
  for (let j = 0; j < 9; j++) {
    const w = 5.6 - j * 0.063
    for (let i = 0; i < 6; i++) {
      const c = i - 2.5
      set('stone', j % 3 === 0 ? 0x6d605c : 0x46484b, 0.39 + r() * 0.22)
      block(
        (c * w) / 6,
        j * 0.126 - 0.043,
        -3.39 - 0.356 * j,
        w / 6 - 0.007,
        0.229,
        0.354,
        0.019,
        0,
        0.014,
      )
      if (j % 3 === 0) {
        set('brass', 0x785736)
        block(
          (c * w) / 6,
          j * 0.126 - 0.065,
          -3.207 - 0.356 * j,
          w / 6 - 0.011,
          0.021,
          0.014,
          0.003,
          0,
          0.002,
        )
      }
    }
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 7; j++) {
      const x = s * (3.09 - j * 0.035),
        z = -3.583 - j * 0.482
      set('stone', 0x4a4947)
      block(x, 0.267 + 0.17 * j, z, 0.489, 1.3, 0.482, 0.025, 0.012, 0.014)
      set('stone', 0x666460)
      block(x, 0.346 + 0.17 * j, z, 0.596, 0.087, 0.49, 0.013)
    }
    belfry(m, s * 2.57, -0.1, -3.02, 1.1, s === -1 ? 3.83 : 1.57, s === -1)
    belfry(m, s * 1.954, 0.41, -5.28, 1.05, 3.61, true)
    belfry(m, s * 3.74, -0.13, s < 0 ? -0.821 : -0.45, 1.25, s < 0 ? 1.58 : 2.18)
    belfry(m, s * 3.447, -0.09, 1.917, 0.85, 1.27)
    for (let i = 0; i < 5; i++) {
      const x = s * (3.32 + i * 0.014),
        z = 1.17 - 0.711 * i
      set('stone', 0x565552)
      block(x, 0.27, z, 0.54, 0.63, 0.709, 0.023, 0.024, 0.012)
      set('stone', 0x797162)
      block(x, 0.32, z, 0.604, 0.076, 0.715)
    }
    for (let j = 0; j < 26; j++) {
      const t = j * 0.113
      const x = s * (0.612 + 0.895 * Math.sin(t)),
        z = -6.93
      set('stone', 0x3b383a)
      block(x, 1.94 + 1.96 * Math.cos(t), z, 0.37, 0.72, 0.59, 0.022, t)
    }
  }
  for (let j = 0; j < 6; j++)
    for (let i = -5; i <= 5; i++) {
      set('stone', 0x454245, 0.7 + r() * 0.46)
      block(i * 0.95 + (j % 2) * 0.475, j * 0.49 + 0.941, -7.08, 0.94, 0.493, 0.61, 0.022)
    }
  for (let i = -1; i <= 1; i++) {
    const x = i * 1.08
    set('brass', 0x4a4037)
    for (let k = -2; k <= 2; k++) {
      const X = x + k * 0.177
      lathe(
        X,
        0,
        -6.73,
        [
          [0.91, 0.023],
          [3.618, 0.023],
          [3.88, 0.008],
        ],
        7,
      )
    }
  }
}

function rubble(m) {
  const { r, set, rock, tau, tri, quad } = m
  const palette = [0x50494a, 0x635847, 0x2e2b28, 0x776655, 0x4e5355, 0x938372, 0x423c39]
  for (let j = 0; j < 49; j++) {
    const a = (tau * (j + r())) / 49
    const d = 2.55 + 0.78 * r()
    const x = d * cos(a),
      z = d * sin(a)
    for (let i = 0; i < 48; i++) {
      const K = i === 0 ? 0.224 : 0.051
      const u = (r() - 0.5) * 1.3,
        v = (r() - 0.5) * 0.98
      const R = (0.006 + K * r() ** 2.5) * smooth(1.12, 2.64, Math.hypot(x + u, z + v))
      const y = Math.hypot(x + u, z + v) > 2.865 ? -0.078 : -0.009
      set('debris', palette[Math.floor(r() * palette.length)], 0.49 + r() * 0.53)
      rock(x + u, y + 0.33 * R, z + v, R, R * (0.36 + 0.63 * r()), R * 0.62)
    }
  }
  for (let j = 0; j < 256; j++) {
    const a = r() * tau,
      d = 0.82 + 2.52 * Math.sqrt(r())
    const x = d * cos(a),
      z = d * sin(a),
      y = d > 2.9 ? -0.078 : 0.001
    const ang = tau * r(),
      u = V(0.042 * cos(ang), 0.002, 0.042 * sin(ang)),
      v = V(-u.z * 0.49, 0.008, u.x * 0.49),
      p = V(x, y, z)
    set('ash', j % 4 === 0 ? 0x823322 : 0x5d4328, 0.43 + 0.62 * r())
    quad(sub(p, u), add(p, v), add(p, u), sub(p, v), 0.53, 0.83, 1, 0.73)
  }
  for (let j = 0; j < 173; j++) {
    const a = r() * tau,
      R = 2.436 + 0.827 * r(),
      cx = R * cos(a),
      cz = R * sin(a)
    for (let i = 0; i < 14; i++) {
      const w = r() * tau,
        x = cx + 0.226 * (r() - 0.5),
        z = cz + 0.3 * (r() - 0.5),
        y = R > 2.878 ? -0.092 : -0.017
      const k = 0.012 + r() * 0.097,
        h = k * 1.36,
        s = sin(w),
        c = cos(w)
      const base = V(x, y, z),
        tip = V(x + k * c, y + h, z + k * s),
        right = V(-s * 0.009, 0, c * 0.009),
        m = mid(base, tip)
      m.y += k * 0.244
      set('ash', r() > 0.3 ? 0x4b4728 : 0x6e643d, 0.55 + r() * 0.52)
      quad(add(base, right), sub(base, right), sub(m, right), add(m, right), 0.18, 0.18, 0.93, 0.93)
      tri(add(m, right), sub(m, right), tip, 0.93, 0.93, 1.28)
    }
  }
}

function votives(m) {
  const { r, set, rock, torus, tau, tube, lathe } = m
  const lights = []
  function candle(x, y, z, h, w) {
    set('wax', 0xc08a54, 0.91 + r() * 0.75)
    lathe(
      x,
      y,
      z,
      [
        [0, w * 1.14, 0.31],
        [0.017, w, 0.72],
        [h - 0.014, w, 1],
        [h, w * 1.07, 1.32],
        [h + 0.007, w * 0.751, 1.42],
        [h - 0.004, 0, 1.41],
      ],
      9,
      0.005,
    )
    set('brass', 0x151310)
    tube(
      [
        [x, y + h, z],
        [x + 0.004, y + h + 0.021, z],
      ],
      0.003,
      4,
      Z,
    )
    lights.push([x, y + h + 0.006, z, w * 1.87, 0.073 + r() * 0.044, 1])
  }
  function pyre(x, y, z, s) {
    const ring = (points, mat = 'brass', c = 0x644630) => {
      set(mat, c)
      lathe(
        x,
        y,
        z,
        points.map(([a, b, k]) => [a * s, b * s, k]),
        16,
        0.003,
      )
    }
    ring(
      [
        [0, 0.254, 0.4],
        [0.095, 0.254, 1],
        [0.166, 0.193, 1],
        [0.177, 0.135, 1],
        [0.26, 0.132, 0.7],
        [0.965, 0.086, 0.8],
        [1.06, 0.19, 1],
        [1.14, 0.196, 1],
      ],
      'stone',
      0x555354,
    )
    for (const h of [0.154, 0.201, 0.335, 0.727, 0.798, 0.98])
      torus(x, y + h * s, z, (0.151 - 0.046 * h) * s, 0.014 * s, 19, 6)
    ring(
      [
        [0.914, 0.102],
        [0.98, 0.151],
        [1.045, 0.257],
        [1.128, 0.302],
        [1.139, 0.31],
        [1.167, 0.296],
        [1.137, 0.264],
        [1.08, 0.22],
        [1.08, 0.004],
      ],
      'brass',
      0x775632,
    )
    set('brass', 0x9d784a)
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8
      const line = [
        [0.102, 0.778, 0.006],
        [0.155, 0.946, 0.012],
        [0.298, 1.102, 0.016],
        [0.303, 1.206, 0.015],
        [0.276, 1.295, 0.001],
      ]
      tube(
        line.map(([d, h, t]) => [x + s * d * cos(a), y + s * h, z + s * d * sin(a), t * s]),
        0.01,
        7,
        V(-sin(a), 0, cos(a)),
      )
    }
    for (let i = 0; i < 21; i++) {
      const t = r() * tau,
        d = r() * 0.214 * s,
        X = x + d * cos(t),
        Z = z + d * sin(t)
      set(i % 4 === 0 ? 'flame' : 'brass', i % 4 === 0 ? 0xff5214 : 0x421905, i % 4 === 0 ? 2.65 : 0.83)
      rock(X, y + s * 1.139, Z, 0.059 * s, 0.043 * s, 0.051 * s)
      if (i % 3 === 0)
        lights.push([X, y + s * 1.151, Z, s * (0.13 + 0.11 * r()), s * (0.23 + 0.29 * r()), 0])
    }
  }
  for (const s of [-1, 1]) {
    pyre(2.684 * s, -0.031, s < 0 ? -1.549 : -1.982, s < 0 ? 0.823 : 0.733)
    for (let i = 0; i < 12; i++) {
      const x = s * (2.147 + 0.445 * r()),
        z = -1.934 - r() * 0.39
      const y = Math.hypot(x, z) > 2.87 ? -0.084 : -0.014
      candle(x, y, z, 0.055 + r() ** 2 * 0.278, 0.023 + r() * 0.029)
    }
    for (let i = 0; i < 9; i++)
      candle(
        s * (1.59 + r() * 0.44),
        -0.047 + 0.126 * Math.floor(i / 3),
        -3.37 - 0.356 * Math.floor(i / 3) + 0.089 * (r() - 0.5),
        0.06 + r() * 0.18,
        0.021,
      )
    for (let i = 0; i < 6; i++)
      candle(s * (2.73 + 0.2 * r()), -0.012, 0.199 - 0.327 * r(), 0.055 + 0.192 * r(), 0.026)
    const at = (t) =>
      V(s * (3.243 - 0.598 * t), 0.656 + 0.501 * t - 0.321 * sin(PI * t), 0.624 - 2.49 * t)
    for (let i = 0; i < 39; i++) {
      const t = i / 38,
        a = at(t),
        dir = sub(at(t + 0.01), a).normalize()
      const p = cross(dir, i % 2 ? X : Y).normalize(),
        pts = []
      for (let j = 0; j <= 8; j++) {
        const q = (tau * j) / 8
        pts.push(add(add(a, dir, 0.052 * cos(q)), p, 0.031 * sin(q)).toArray())
      }
      set('brass', 0x786852)
      tube(pts, 0.007, 5, cross(dir, p))
    }
  }
  return lights
}

export function court(uniforms) {
  const root = new T.Group()
  root.rotation.y = 23 * D
  root.name = 'Ash Cloister'
  const m = mason()
  roundel(m)
  architecture(m)
  rubble(m)
  const flames = votives(m)
  const make = (metalness, roughness, type, options = {}) => {
    const mat = new T.MeshStandardMaterial({ metalness, roughness, vertexColors: true, ...options })
    if (type) weather(mat, uniforms, type)
    return mat
  }
  const mats = {
    stone: make(0.063, 0.79, 'stone'),
    floor: make(0.129, 0.76, 'floor'),
    brass: make(0.756, 0.448, 'metal'),
    debris: make(0.061, 0.77),
    ash: make(0.045, 0.82, null, { side: T.DoubleSide }),
    wax: make(0.04, 0.57),
    flame: new T.MeshBasicMaterial({ vertexColors: true }),
  }
  m.finish(root, mats)
  return { root, mats, flames }
}
