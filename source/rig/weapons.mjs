import { V, PI, cos, sin, rx, rz, mix, mid, clamp } from '../math.mjs'
import { Forge } from './forge.mjs'

const axial = rz(-90)
export const hammerX = 0.865,
  hammerR = 0.163,
  hammerH = 0.289
export const tipX = { greatsword: 1.373, spear: 1.475, daggers: 0.526, hammer: hammerX, bow: 0.899 }
export const nockH = 0.049
const line = (f, m, from, to, r, opt = {}) =>
  f.loft(
    m,
    [
      [from, r],
      [to, r],
    ],
    { q: axial, n: 16, ...opt },
  )
function collar(f, x, r, d, mat = 'gold', opt = {}) {
  f.ring(mat, [x, 0, 0], r, d, { q: axial, ...opt })
}
function hilt(f, from, to, r) {
  line(f, 'rubber', from, to, r)
  const n = Math.round((to - from) / 0.021)
  for (let i = 0; i < n; i++) {
    const x = mix(from, to, (i + 0.5) / n)
    collar(f, x, r * 1.055, ((to - from) / n) * 0.9, i === 0 || i === n - 1 ? 'gold' : 'graphite', {
      n: 12,
    })
  }
  for (const x of [from, to]) collar(f, x, r * 1.18, 0.009, 'edge')
}
function pommel(f, x, r) {
  const ps = [
    [-1.26, 0.23],
    [-0.95, 0.99],
    [-0.46, 1],
    [0.47, 0.72],
    [0.62, 0.52],
    [1, 0.52],
  ]
  f.loft(
    'gold',
    ps.map(([k, d]) => [x + k * r, r * d]),
    { q: axial, n: 9, ex: 0.75 },
  )
  collar(f, x - r * 0.86, r * 1.032, 0.009, 'edge', { n: 9 })
  collar(f, x + r * 0.57, r * 0.83, 0.011, 'iron')
  collar(f, x - r * 1.26, r * 0.3, 0.005, 'core')
}

function edge(f, profile, { center = 0.31, bevel = 0.77 } = {}) {
  for (let s of [-1, 1])
    for (let a of [-1, 1]) {
      const bands = [
        [0, 1, 'blade'],
        [center, 0.83, 'blade'],
        [bevel, 0.55, 'gold'],
        [0.937, 0.31, 'edge'],
        [1, 0],
      ]
      for (let b = 0; b < bands.length - 1; b++) {
        const [v0, d0, m] = bands[b],
          [v1, d1] = bands[b + 1]
        f.grid(
          m,
          profile.length - 1,
          1,
          (u, t, i) => {
            const [x, y, z, d] = profile[i]
            return V(x, y + a * z * mix(v0, v1, t), s * d * mix(d0, d1, t))
          },
          { flip: a * s < 0, tint: b === 0 ? 0.82 : b === 1 ? 1.05 : 1 },
        )
      }
    }
}
function guard(f, x, r, h) {
  const stem = []
  for (let i = -9; i <= 9; i++) {
    const t = i / 9
    stem.push([
      x + 0.24 * h * t * t,
      t * h,
      0,
      r * (0.88 - 0.23 * t * t + 0.16 * t ** 8),
      r * 1.45 * (1.25 - 0.6 * t * t),
    ])
  }
  f.sweep('gold', stem, [0, 0, 1], { ex: 0.41, n: 12 })
  for (const s of [-1, 1]) {
    f.oval('edge', [x + 0.24 * h, s * h, 0], [r * 0.75, 0.004, r * 0.9], { ex: 0.6, n: 8, m: 4 })
    f.pin([x, 0, s * r * 1.72], r * 0.91, s, { depth: r * 27 })
    const ps = stem.map((a) => [a[0] - 0.005, a[1], s * a[4], r * 0.095])
    f.sweep('edge', ps, [0, 0, 1], { n: 4 })
  }
}
function sword(f) {
  f.joint('greatsword')
  pommel(f, -0.243, 0.045)
  hilt(f, -0.21, 0.172, 0.023)
  collar(f, 0.173, 0.035, 0.02)
  guard(f, 0.203, 0.026, 0.198)
  edge(
    f,
    [
      [0.203, 0, 0.064, 0.043],
      [0.262, 0, 0.061, 0.037],
      [0.31, 0, 0.071, 0.034],
      [0.346, 0, 0.092, 0.031],
      [0.393, 0, 0.077, 0.029],
      [0.53, 0, 0.073, 0.026],
      [1.12, 0, 0.067, 0.022],
      [1.178, 0, 0.061, 0.021],
      [1.253, 0, 0.041, 0.019],
      [tipX.greatsword, 0, 0, 0.0003],
    ],
    { bevel: 0.709, center: 0.22 },
  )
  for (const s of [-1, 1]) {
    f.sweep(
      'gold',
      [
        [0.211, 0, s * 0.044, 0.016, 0.004],
        [0.42, 0, s * 0.031, 0.012, 0.004],
        [0.617, 0, s * 0.026, 0.008, 0.003],
        [0.637, 0, s * 0.026, 0.004, 0.002],
        [0.987, 0, s * 0.024, 0.0006, 0.001],
      ],
      [0, 0, 1],
      { n: 6 },
    )
  }
}
function spear(f) {
  f.joint('spear')
  line(f, 'graphite', -1.08, 0.939, 0.0205)
  for (const x of [-1.04, -0.984, -0.725, -0.461, -0.02, 0.386, 0.694, 0.858]) collar(f, x, 0.0235, 0.013)
  for (const s of [-1, 1])
    f.sweep(
      'gold',
      [
        [-0.98, 0, 0.0206 * s, 0.001],
        [-0.7, 0, 0.0206 * s, 0.0017],
        [0.681, 0, 0.0206 * s, 0.001],
      ],
      [0, 1, 0],
      { n: 5 },
    )
  hilt(f, -0.418, -0.21, 0.022)
  hilt(f, 0.22, 0.376, 0.022)
  pommel(f, -1.1, 0.041)
  f.loft(
    'gold',
    [
      [0.727, 0.024],
      [0.788, 0.026],
      [0.799, 0.034],
      [0.862, 0.037],
      [0.882, 0.026],
      [0.937, 0.033],
      [0.97, 0.021],
    ],
    { q: axial, n: 10 },
  )
  collar(f, 0.793, 0.036, 0.009, 'edge')
  collar(f, 0.863, 0.039, 0.017, 'iron')
  edge(
    f,
    [
      [0.899, 0, 0.019, 0.026],
      [0.965, 0, 0.036, 0.03],
      [1.01, 0, 0.074, 0.034],
      [1.053, 0, 0.064, 0.03],
      [1.162, 0, 0.058, 0.027],
      [1.312, 0, 0.042, 0.022],
      [1.403, 0, 0.023, 0.011],
      [tipX.spear, 0, 0.0002, 0.0001],
    ],
    { bevel: 0.68 },
  )
  for (const s of [-1, 1])
    f.sweep(
      'edge',
      [
        [0.93, 0, s * 0.03, 0.008],
        [1.023, 0, s * 0.035, 0.01],
        [1.227, 0, s * 0.025, 0.001],
      ],
      [0, 1, 0],
      { n: 5 },
    )
}
function knife(f, s) {
  f.joint(s === 1 ? 'dagger_r' : 'dagger_l')
  pommel(f, -0.088, 0.026)
  hilt(f, -0.069, 0.079, 0.019)
  guard(f, 0.087, 0.015, 0.089)
  edge(
    f,
    [
      [0.086, 0, 0.025, 0.018],
      [0.136, 0, 0.048, 0.016],
      [0.168, -0.003, 0.039, 0.015],
      [0.266, -0.007, 0.037, 0.014],
      [0.346, -0.002, 0.035, 0.011],
      [0.434, 0.019, 0.024, 0.009],
      [0.493, 0.045, 0.011, 0.006],
      [tipX.daggers, 0.068, 0, 0.0002],
    ],
    { bevel: 0.65 },
  )
  for (const a of [-1, 1])
    f.sweep(
      'gold',
      [
        [0.098, 0, a * 0.018, 0.009],
        [0.224, -0.006, a * 0.015, 0.004],
        [0.36, 0.001, a * 0.012, 0.0004],
      ],
      [0, 1, 0],
      { n: 6 },
    )
}
function maul(f) {
  f.joint('hammer')
  line(f, 'graphite', -0.399, 0.823, 0.029)
  pommel(f, -0.405, 0.039)
  hilt(f, -0.347, 0.196, 0.026)
  for (const x of [-0.34, 0.224, 0.491, 0.626, 0.665]) collar(f, x, 0.034, 0.019, 'gold')
  f.loft(
    'gold',
    [
      [0.62, 0.036],
      [0.653, 0.042],
      [0.676, 0.075],
      [0.709, 0.078],
      [0.758, 0.092],
    ],
    { q: axial, n: 12 },
  )
  const config = { center: [hammerX, 0, 0], ex: 0.33, n: 16 }
  f.loft(
    'iron',
    [
      [-0.202, 0.136, 0.114],
      [-0.146, 0.127, 0.118],
      [-0.091, 0.124, 0.112],
      [0.091, 0.124, 0.112],
      [0.146, 0.127, 0.118],
      [0.202, 0.136, 0.114],
    ],
    config,
  )
  for (const s of [-1, 1]) {
    const opt = { ...config, q: rx(s === 1 ? 0 : 180) }
    f.loft(
      'blade',
      [
        [0.103, 0.125, 0.114],
        [0.134, 0.148, 0.125],
        [0.155, 0.159, 0.136],
        [0.216, 0.162, 0.137],
        [0.229, 0.156, 0.13],
      ],
      opt,
    )
    f.loft(
      'gold',
      [
        [0.222, 0.155, 0.13],
        [0.238, 0.163, 0.138],
        [0.269, 0.163, 0.138],
        [0.286, 0.142, 0.118],
        [hammerH, 0.127, 0.102],
      ],
      opt,
    )
    f.loft(
      'edge',
      [
        [0.233, 0.163, 0.137],
        [0.239, hammerR + 0.0004, 0.138],
        [0.245, 0.163, 0.138],
      ],
      { ...opt, cap: false },
    )
    f.loft(
      'graphite',
      [
        [0.158, 0.161, 0.136],
        [0.172, 0.163, 0.137],
      ],
      opt,
    )
    f.ring('graphite', [hammerX, 0, 0.11 * s], 0.102, 0.018, { q: rx(90) })
    f.pin([hammerX, 0, 0.123 * s], 0.082, s, { depth: 1.6 })
    f.ring('iron', [hammerX, 0, 0.151 * s], 0.046, 0.008, { q: rx(90), n: 8 })
    f.ring('gold', [hammerX, 0, 0.156 * s], 0.035, 0.009, { q: rx(90), n: 8 })
    f.ring('edge', [hammerX, 0, 0.161 * s], 0.024, 0.005, { q: rx(90), n: 8 })
    for (let a of [-1, 1]) {
      for (let y of [-1, 1])
        f.oval('gold', [hammerX + a * 0.094, y * 0.094, s * 0.11], [0.009, 0.009, 0.006], { n: 8, m: 4 })
    }
  }
  collar(f, 1, 0.06, 0.02, 'gold', { n: 8 })
}
function archery(f) {
  f.joint('bow')
  f.loft('graphite', [
    [-0.14, 0.017],
    [-0.115, 0.026],
    [0.08, 0.022],
    [0.137, 0.032],
    [0.155, 0.017],
  ])
  for (let y = -5; y <= 4; y++) f.ring('rubber', [0, y * 0.017, 0], 0.025, 0.015, { n: 12 })
  for (const s of [-1, 1]) {
    const joint = s > 0 ? 'upper_tip' : 'lower_tip'
    const pts = [
      [0, 0.028, 0.026],
      [0.028, 0.094, 0.036],
      [0.044, 0.162, 0.037],
      [0.039, 0.205, 0.033],
      [0.02, 0.26, 0.03],
      [-0.011, 0.332, 0.024],
      [-0.063, 0.414, 0.022],
      [-0.126, 0.493, 0.02],
      [-0.18, 0.576, 0.018],
      [-0.205, 0.636, 0.016],
      [-0.211, 0.697, 0.014],
      [-0.187, 0.768, 0.011],
      [-0.155, 0.811, 0.002],
    ]
    const w = (_, v, i) => ['bow', joint, clamp((i - 3) / 8, 0, 1) ** 1.56]
    const points = pts.map(([x, y, r]) => [x, nockH + y * s, 0, r, r * 0.71])
    f.sweep('blade', points, [0, 0, 1], { n: 12, ex: 0.57, pointWeight: w })
    f.sweep(
      'gold',
      points.map(([x, y, z, r]) => [x + r, y, 0, r * 0.24, r * 0.62]),
      [0, 0, 1],
      { n: 8, pointWeight: w },
    )
    f.sweep(
      'gold',
      points.slice(8).map(([x, y, z, r]) => [x, y, 0, r * 1.15, r * 0.91]),
      [0, 0, 1],
      { n: 10, ex: 0.7, pointWeight: (_, v, i) => w(0, 0, i + 8) },
    )
    f.sweep(
      'gold',
      [
        [0.02, nockH + 0.04 * s, 0, 0.006],
        [0.071, nockH + 0.099 * s, 0, 0.015],
        [0.102, nockH + 0.191 * s, 0, 0.0006],
      ],
      [0, 0, 1],
      { n: 7 },
    )
    f.ring('gold', [0, nockH + 0.048 * s, 0], 0.033, 0.02)
    for (const a of [-1, 1]) f.pin([0.035, nockH + 0.118 * s, 0.021 * a], 0.023, a, { depth: 0.55 })
    const a = V(-0.187, nockH, 0),
      b = V(-0.187, nockH + 0.768 * s, 0)
    f.grid(
      'string',
      1,
      6,
      (u, v) => mid(a, b, u).add(V(0.0021 * cos(2 * PI * v), 0, 0.0021 * sin(2 * PI * v))),
      {
        wrap: true,
        flip: s < 0,
        pointWeight: (u) => ['nock', joint, u],
      },
    )
  }
  for (let a = 1; a <= 2; a++) {
    f.joint('arrow_' + a)
    line(f, 'graphite', -0.035, 0.823, 0.007, { n: 10 })
    for (const x of [-0.027, 0.002, 0.141, 0.798]) collar(f, x, 0.01, 0.015, 'gold', { n: 10 })
    edge(
      f,
      [
        [0.803, 0, 0.016, 0.008],
        [0.811, 0, 0.032, 0.011],
        [0.831, 0, 0.024, 0.012],
        [tipX.bow, 0, 0.0001, 0.0003],
      ],
      { bevel: 0.45 },
    )
    for (let j = 0; j < 3; j++) {
      f.sweep(
        'silk',
        [
          [0, 0.006, 0, 0.002],
          [0.03, 0.017, 0, 0.014, 0.003],
          [0.084, 0.015, 0, 0.011, 0.003],
          [0.139, 0.003, 0, 0.001],
        ].map(([x, y, z, r, d]) => [
          x,
          y * cos((2 * PI * j) / 3),
          y * sin((2 * PI * j) / 3),
          r,
          d || 0.0025,
        ]),
        [0, -sin((2 * PI * j) / 3), cos((2 * PI * j) / 3)],
        { n: 6, ex: 0.6 },
      )
    }
  }
}
export function buildWeapon(rig, mats) {
  const f = new Forge(rig.list, mats)
  switch (rig.type) {
    case 'greatsword':
      sword(f)
      break
    case 'spear':
      spear(f)
      break
    case 'daggers':
      knife(f, 1)
      knife(f, -1)
      break
    case 'hammer':
      maul(f)
      break
    case 'bow':
      archery(f)
      break
    default:
      throw new Error('Unknown weapon: ' + rig.type)
  }
  return f.finish('Weapon • ' + rig.type, rig.skeleton, rig.model)
}
