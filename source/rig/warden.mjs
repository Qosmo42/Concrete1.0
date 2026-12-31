import { V, D, PI, rz, mix, cross, add, sub, mid, sin, cos, smooth } from '../math.mjs'
import { side } from './skeleton.mjs'
import { Forge } from './forge.mjs'
import { hand, scarf } from './body.mjs'

const symmetric = [-1, 1]
const pp = (x, n) => Math.sign(x) * Math.abs(x) ** n

function line(f, mat, path, r = 0.002, axis = [0, 0, 1], opt = {}) {
  f.sweep(
    mat,
    path.map((p, i) => [...p.slice(0, 3), p[3] ?? r, p[4] ?? p[3] ?? r]),
    axis,
    { n: 6, ...opt },
  )
}
function stud(f, p, r = 0.004, mat = 'edge') {
  f.oval(mat, p, [r, r, r], { n: 7, m: 4 })
}
function armor(
  f,
  profile,
  {
    metal = 'shell',
    from = 0,
    to = 360,
    pleats = 8,
    groove = 0.009,
    ex = 0.922,
    n = 36,
    warp,
    edge = 1,
    studs = 0,
    tint = 1,
  } = {},
) {
  const shape = (p, a, i, j) => {
    const g = 1 + groove * (0.6 * cos(a * pleats) + 0.4 * cos(2 * pleats * a))
    const row = profile[i]
    p.x = (p.x - (row[3] || 0)) * g + (row[3] || 0)
    p.z = (p.z - (row[4] || 0)) * g + (row[4] || 0)
    if (warp) warp(p, a, i, j)
  }
  const sample = (i, a, extend = 0.001) => {
    const [h, r, w = r, c = 0, z = 0, k = ex] = profile[i],
      p = V(c + (r + extend) * pp(cos(a), k), h, z + (w + extend) * pp(sin(a), k))
    shape(p, a, i, 0)
    return p
  }
  const last = profile.length - 1
  f.loft(metal, profile, {
    n,
    from,
    to,
    ex,
    warp: shape,
    tint: (u, v, i) =>
      tint *
      (0.937 +
        0.046 * cos(pleats * mix(from, to, v) * D) +
        0.017 * cos(2 * pleats * mix(from, to, v) * D)) *
      (i === last ? 0.87 : 1),
  })
  if (edge) {
    const border = (i, r, m, dy) => {
      const points = []
      for (let j = 0; j <= n; j++) {
        const a = mix(from, to, j / n) * D,
          p = sample(i, a)
        p.y += dy
        points.push(p.toArray())
      }
      line(f, m, points, r, [0, 1, 0])
    }
    border(0, 0.0032, 'gold', 0.001)
    border(0, 0.00125, 'edge', -0.002)
    if (edge > 1) border(last, 0.0023, 'gold', 0)
    if (studs)
      for (let i = 0; i < studs; i++) {
        const p = sample(0, mix(from, to, (i + 0.5) / studs) * D, 0.0018)
        p.y += 0.009
        stud(f, p.toArray(), 0.00315)
      }
  }
  return sample
}
function feather(f, start, middle, end, r, dir, mat = 'shell', stem = 'gold') {
  const a = V(...start),
    b = V(...middle),
    c = V(...end),
    normal = V(...dir).normalize()
  const paths = []
  for (let j = 0; j <= 7; j++) {
    const t = j / 7,
      w = r * (0.44 * (1 - t) + 0.785 * sin(PI * t) ** 0.8)
    const p = mid(mid(a, b, t), mid(b, c, t), t)
    const d = mid(sub(b, a), sub(c, b), t).normalize()
    const h = cross(d, normal).normalize()
    const k = cross(h, d).normalize()
    paths.push({ p, w, h, k, t })
  }
  f.grid(
    mat,
    7,
    8,
    (u, v, j) => {
      const { p, w, h, k } = paths[j],
        angle = 2 * PI * v
      return add(add(p, h, w * pp(cos(angle), 0.77)), k, w * pp(sin(angle), 1.44) * 0.37)
    },
    { wrap: true, tint: (u, v) => 0.42 + 0.45 * u + 0.09 * cos(PI * 6 * v) },
  )
  line(
    f,
    stem,
    paths.map(({ p, w, k, t }) => [...add(p, k, w * 0.41).toArray(), 0.001 + 0.13 * w]),
    0.002,
    dir,
    { n: 5 },
  )
}

function mask(f) {
  f.joint('neck')
  f.loft(
    'mail',
    [
      [-0.083, 0.071],
      [0.014, 0.064],
      [0.095, 0.062],
    ],
    { n: 26 },
  )
  f.joint('head')
  f.oval('glass', [0.006, 0.086, 0], [0.125, 0.118, 0.092], { m: 16, n: 36, ex: 0.83 })
  const face = armor(
    f,
    [
      [-0.034, 0.038, 0.014, 0.073],
      [-0.017, 0.062, 0.048, 0.057],
      [0.028, 0.094, 0.08, 0.033],
      [0.061, 0.113, 0.089, 0.017],
      [0.089, 0.112, 0.093, 0.019],
    ],
    {
      metal: 'bronze',
      n: 48,
      ex: 0.95,
      groove: 0.007,
      pleats: 6,
      edge: 0,
      warp: (p, a, i) => {
        const z = Math.abs(sin(a)),
          front = Math.max(0, cos(a))
        p.y += (-0.02 + 0.061 * z * z) * (i / 4) ** 3
        p.x += (0.028 - 0.003 * i) * front ** 13
        p.y += 0.039 * z * z * (1 - i / 4) ** 2
      },
    },
  )
  armor(
    f,
    [
      [0.12, 0.132, 0.099],
      [0.136, 0.127, 0.101],
      [0.19, 0.111, 0.093, -0.006],
      [0.221, 0.069, 0.061, -0.013],
      [0.241, 0.011, 0.01, -0.02],
    ],
    {
      metal: 'bronze',
      n: 42,
      groove: 0.014,
      edge: 1,
      warp: (p, a, i) => {
        const front = Math.max(0, cos(a))
        p.x += 0.031 * front ** 8 * (1 - i / 4)
        p.y +=
          (0.022 * Math.abs(sin(2 * a)) - 0.037 * front ** 17 - 0.047 * Math.max(0, -cos(a))) *
          (1 - i / 4)
      },
    },
  )
  for (const s of symmetric) {
    const rim = Array.from({ length: 19 }, (_, i) => face(4, s * i * 0.084, 0.0017).toArray())
    line(f, 'gold', rim, 0.00263, [0, 1, 0])
    const ray = [
      [0.137, 0.088, 0.014],
      [0.135, 0.093, 0.026],
      [0.128, 0.102, 0.047],
      [0.118, 0.109, 0.065],
      [0.101, 0.117, 0.077],
    ]
    line(
      f,
      'core',
      ray.map(([x, y, z], i) => [x, y, s * z, [0.0002, 0.0029, 0.0032, 0.0021, 0.0002][i]]),
      0.002,
      [0, 1, 0],
    )
    line(
      f,
      'graphite',
      Array.from({ length: 5 }, (_, i) => face(i, (0.17 + 0.145 * i) * s, 0.0012).toArray()),
      0.00154,
    )
    line(
      f,
      'gold',
      Array.from({ length: 5 }, (_, i) => face(i, (0.139 + 0.145 * i) * s, 0.0014).toArray()),
      0.00124,
    )
    for (let j = 0; j < 3; j++)
      line(
        f,
        'plumes',
        [
          [0.128 - j * 0.005, 0.016 + j * 0.004, s * (0.028 + j * 0.012)],
          [0.126 - j * 0.007, 0.042 + j * 0.005, s * (0.047 + j * 0.013)],
        ],
        0.0017,
      )
  }
  line(
    f,
    'gold',
    [
      [0.113, -0.021, 0, 0.001],
      [0.15, 0.031, 0, 0.0039],
      [0.157, 0.073, 0, 0.001],
    ],
    0.003,
  )
  const p = armor(
    f,
    [
      [-0.037, 0.158, 0.132, -0.035],
      [0.018, 0.165, 0.125, -0.026],
      [0.076, 0.17, 0.124, -0.028],
      [0.14, 0.166, 0.122, -0.025],
      [0.189, 0.159, 0.114, -0.021],
      [0.22, 0.141, 0.092, -0.025],
      [0.242, 0.103, 0.067, -0.031],
      [0.261, 0.044, 0.035, -0.018],
      [0.267, 0.016, 0.009, -0.008],
    ],
    {
      metal: 'plumes',
      from: 32,
      to: 328,
      pleats: 13,
      groove: 0.036,
      edge: 0,
      n: 56,
      warp: (p, a, i) => {
        const z = Math.abs((a - PI) / PI)
        p.y += 0.094 * z ** 3 * Math.max(0, 1 - 0.11 * i) + 0.021 * cos(a)
        p.x += Math.max(0, cos(a)) ** 4 * (0.011 + 0.062 * smooth(0, 4, i)) - 0.021 * (1 - z)
        p.z *= 1 + 0.041 * sin(7 * a + i * 0.6)
      },
    },
  )
  for (const s of symmetric) {
    const path = Array.from({ length: 9 }, (_, i) => p(i, s === 1 ? 32 * D : 328 * D, 0.0006))
    const front = [
      [0.063, -0.042, 0.098],
      [0.079, 0.019, 0.104],
      [0.092, 0.077, 0.104],
      [0.129, 0.129, 0.083],
      [0.177, 0.166, 0.026],
      [0.178, 0.171, 0],
      [0.096, 0.254, 0],
      [0.025, 0.279, 0],
      [-0.023, 0.284, 0],
    ]
    f.grid(
      'plumes',
      8,
      9,
      (u, v, i) => {
        const [x, y, z] = front[i]
        const a = path[i],
          b = V(x, y, z * s)
        const e = mid(a, b, v)
        e.y += Math.sin(PI * v) * 0.013
        e.z += s * 0.006 * sin(3 * v * PI + u * 5) * sin(PI * v)
        return e
      },
      { flip: s < 0, tint: (u, v) => 0.83 + 0.153 * cos(5 * PI * v + 2 * u) },
    )
    line(
      f,
      'gold',
      front.slice(0, 6).map(([x, y, z], i) => [x, y, z * s, i === 0 ? 0.0013 : 0.00273]),
      0.0027,
      [0, 0, s],
    )
    line(
      f,
      'mantle',
      front
        .slice(0, 6)
        .map(([x, y, z], i) => [x - 0.009, y + 0.002, (z + 0.006) * s, i === 0 ? 0.002 : 0.0044]),
      0.004,
      [0, 0, 1],
    )
    line(
      f,
      'leather',
      path.slice(1, 7).map((k, i) => [k.x, k.y + 0.001, k.z + s * 0.00052, 0.00165]),
      0.0017,
    )
    for (let j = 1; j < 3; j++) {
      const angle = s === 1 ? (33 + j * 17) * D : (327 - j * 17) * D
      line(
        f,
        j === 2 ? 'leather' : 'mantle',
        Array.from({ length: 7 }, (_, i) => p(i, angle, 0.00078).toArray()),
        0.00134,
      )
    }
  }
  f.oval('plumes', [-0.029, 0.211, 0], [0.156, 0.057, 0.099], { q: rz(4), n: 31, m: 12 })
  f.grid(
    'plumes',
    3,
    14,
    (u, v, i) => {
      const P = [
        [0.178, 0.171, 0],
        [0.096, 0.254, 0.045],
        [0.025, 0.279, 0.035],
        [-0.023, 0.284, 0.018],
      ][i]
      return V(
        P[0] - 0.013 * Math.abs(v * 2 - 1),
        P[1] - 0.021 * Math.abs(v * 2 - 1) ** 1.7,
        P[2] * (v * 2 - 1),
      )
    },
    { tint: (u, v) => 0.716 + 0.139 * cos(6 * PI * v) },
  )
  for (const s of symmetric) {
    for (let i = 0; i < 6; i++) {
      const a = 0.44 + i * 0.137
      line(
        f,
        'edge',
        Array.from({ length: 6 }, (_, j) => face(Math.min(4, j), s * (a - j * 0.036), 0.0016).toArray()),
        0.00065,
      )
    }
    for (let i = 0; i < 9; i++) {
      const z = s * (0.001 + i * 0.0094),
        y = 0.175 - i * 0.0049,
        x = 0.163 - i * 0.005
      stud(f, [x, y, z], 0.0026, 'gold')
    }
  }
  stud(f, [0.174, 0.169, 0], 0.011, 'bronze')
  stud(f, [0.18, 0.168, 0], 0.006, 'edge')
}
function loop(
  f,
  c,
  r,
  rx,
  ry,
  t,
  material = 'gold',
  basis = [
    [1, 0, 0],
    [0, 1, 0],
  ],
) {
  const path = []
  for (let j = 0; j <= 24; j++) {
    const a = (j / 24) * PI * 2
    const p = V(...c)
      .addScaledVector(V(...basis[0]), r * rx * cos(a))
      .addScaledVector(V(...basis[1]), r * ry * sin(a))
    path.push(p.toArray())
  }
  line(f, material, path, t, cross(V(...basis[0]), V(...basis[1])).toArray())
}

function belt(f, y, r, w, a, thick, m = 'leather') {
  const cut = armor(
    f,
    [
      [y, r, w],
      [y + 0.005, r + 0.004, w + 0.003],
      [y + thick - 0.006, r + 0.004, w + 0.003],
      [y + thick, r, w],
    ],
    {
      metal: m,
      ex: 0.854,
      n: 46,
      pleats: 4,
      edge: 0,
      groove: 0.005,
      warp: (p, h) => {
        p.y += a * sin(h) + 0.006 * sin(3 * h + 0.6)
      },
    },
  )
  for (let i of [1, 2]) {
    const length = 40
    line(
      f,
      'selvedge',
      Array.from({ length: length + 1 }, (_, j) => cut(i, (PI * 2 * j) / length, 0.00075).toArray()),
      0.00082,
      [0, 1, 0],
    )
  }
  for (const s of symmetric)
    for (let j = 0; j < 3; j++) {
      let p = cut(1, s * (0.224 + j * 0.178), 0.002)
      p.y += 0.5 * thick - 0.005
      stud(f, p.toArray(), 0.0033, 'gold')
    }
  return cut
}

function cuirass(f) {
  f.joint('pelvis')
  f.loft(
    'rubber',
    [
      [-0.117, 0.062, 0.066],
      [-0.072, 0.086, 0.117],
      [-0.01, 0.106, 0.138],
      [0.061, 0.097, 0.128],
      [0.083, 0.086, 0.119],
    ],
    { n: 30, ex: 0.78 },
  )
  f.loft(
    'weave',
    [
      [-0.078, 0.108, 0.15],
      [-0.05, 0.114, 0.155],
      [-0.019, 0.115, 0.149],
      [0.024, 0.11, 0.148],
      [0.044, 0.109, 0.143],
      [0.071, 0.103, 0.132],
    ],
    {
      n: 52,
      warp: (p, a, i) => {
        p.y += 0.026 * sin(a) + 0.011 * sin(3 * a + 0.69 * i)
        p.x *= 1 + 0.021 * sin(8 * a + i)
      },
    },
  )
  const panel = belt(f, -0.013, 0.114, 0.153, -0.03, 0.049, 'mantle')
  belt(f, 0.028, 0.111, 0.15, 0.031, 0.024)
  const buckleBasis = [
    [0, 0, 1],
    [0, 1, 0],
  ]
  loop(f, [0.125, 0.012, 0], 0.033, 1, 0.803, 0.0052, 'gold', buckleBasis)
  loop(f, [0.129, 0.012, 0], 0.025, 1, 0.781, 0.002, 'edge', buckleBasis)
  line(
    f,
    'gold',
    [
      [0.129, 0.01, -0.03],
      [0.134, 0.011, 0.014],
    ],
    0.003,
  )
  for (const s of symmetric) {
    const p = panel(1, s * 1.08, 0.004)
    loop(f, p.toArray(), 0.023, 1, 0.972, 0.0035, 'gold', [
      [0.92, 0, -s * 0.37],
      [0, 1, 0],
    ])
    const q = V(-0.065, 0.012, 0.15 * s)
    f.oval('mantle', q.toArray(), [0.061, 0.074, 0.026], { ex: 0.442, q: rz(4), n: 14, m: 8 })
    f.oval('leather', [-0.064, 0.038, 0.168 * s], [0.06, 0.037, 0.014], {
      ex: 0.63,
      q: rz(-7),
      n: 18,
      m: 7,
    })
    f.oval('gold', [-0.053, 0.023, 0.185 * s], [0.005, 0.005, 0.003], { n: 10, m: 7 })
    line(
      f,
      'leather',
      [
        [0.092, 0.038, s * 0.117, 0.006],
        [0.097, -0.038, 0.134 * s, 0.008],
        [0.083, -0.088, 0.148 * s, 0.007],
        [0.069, -0.098, 0.158 * s, 0.003],
      ],
      0.005,
    )
    for (let j = 0; j < 7; j++) {
      const u = j / 6
      loop(
        f,
        [
          0.087 - 0.157 * u,
          -0.008 - 0.051 * sin(PI * u) + 0.011 * s,
          0.151 * s + sin(PI * u) * 0.019 * s,
        ],
        0.012,
        0.967,
        0.51,
        0.00193,
        j % 2 ? 'gold' : 'edge',
        [
          [1, -0.93 * cos(PI * u), 0],
          [0, j % 2 ? 0.53 : 1, j % 2 ? 0.83 : 0],
        ],
      )
    }
  }
  f.joint('spine_1')
  f.loft(
    'plumes',
    [
      [-0.085, 0.089, 0.112],
      [0.008, 0.085, 0.096],
      [0.104, 0.089, 0.107],
      [0.158, 0.097, 0.119],
    ],
    { n: 30 },
  )
  for (let j = 0; j < 5; j++) {
    const y = -0.024 + 0.032 * j,
      w = 0.106 + 0.008 * Math.abs(j - 1)
    f.loft(
      j === 0 ? 'leather' : 'mantle',
      [
        [y, 0.088, w],
        [y + 0.006, 0.097, w + 0.005],
        [y + 0.017, 0.098, w + 0.004],
        [y + 0.047, 0.092, w],
      ],
      { n: 32, warp: (p, a) => (p.y += 0.023 * sin(a + j * 0.42) - 0.029 * cos(a)) },
    )
  }
  f.joint('spine_2')
  armor(
    f,
    [
      [-0.038, 0.095, 0.118],
      [-0.014, 0.103, 0.123],
      [0.047, 0.109, 0.136],
      [0.098, 0.113, 0.147],
      [0.159, 0.109, 0.14],
    ],
    {
      n: 36,
      metal: 'mail',
      pleats: 13,
      groove: 0.015,
      edge: 0,
      warp: (p, a) => (p.y -= 0.023 * cos(3 * a)),
    },
  )
  for (let j = 0; j < 2; j++)
    belt(f, -0.037 + 0.066 * j, 0.103 + 0.006 * j, 0.125 + j * 0.013, j === 0 ? 0.03 : -0.016, 0.021)
  f.joint('chest')
  const wrap = armor(
    f,
    [
      [-0.117, 0.101, 0.127],
      [-0.067, 0.109, 0.141],
      [-0.016, 0.121, 0.157],
      [0.042, 0.126, 0.162],
      [0.091, 0.121, 0.164],
      [0.123, 0.113, 0.163],
      [0.154, 0.092, 0.14],
      [0.17, 0.064, 0.082],
    ],
    {
      metal: 'mantle',
      n: 52,
      ex: 0.9,
      pleats: 10,
      groove: 0.008,
      edge: 0,
      warp: (p, a, i) => {
        p.y += 0.021 * sin(3 * a + i * 0.46) - 0.043 * cos(a) * cos(a) * (1 - i / 7)
      },
    },
  )
  const bib = (u, v, d = 0) => {
    const breadth = 0.035 + 0.099 * sin(PI * (0.062 + v * 0.76)) ** 0.782 + 0.016 * v
    const z = (1 - 2 * u) * breadth
    const y =
      -0.163 + v * 0.292 + 0.049 * (1 - v) ** 3 * (z / breadth) ** 2 - 0.026 * (z / breadth) ** 2 * v ** 5
    const cast =
      0.015 * Math.exp(-((u - 0.5) ** 2 * 67 + (v - 0.751) ** 2 * 109)) + 0.008 * sin(PI * v) ** 2
    const x =
      0.14 + 0.021 * sin(PI * v) - 0.033 * (1 - v) ** 3 - 0.028 * v ** 6 - 0.059 * (z / 0.16) ** 2 + cast
    return V(x + d, y, z)
  }
  f.grid('breast', 38, 52, (v, u) => bib(u, v), {
    flip: true,
    coords: (v, u) => [0.095 + 0.81 * u, 0.031 + 0.958 * (v + 0.125 * sin(PI * v))],
    tint: (v, u) => 0.837 + 0.158 * sin(u * PI),
  })
  for (const s of [0, 1]) {
    line(
      f,
      'gold',
      Array.from({ length: 27 }, (_, i) => bib(s, i / 26, 0.0006).toArray()),
      0.0044,
      [0, 0, 1],
    )
    line(
      f,
      'gold',
      Array.from({ length: 31 }, (_, i) => bib(i / 30, s, 0.0005).toArray()),
      0.0036,
      [0, 1, 0],
    )
    const near = s ? 0.975 : 0.025
    line(
      f,
      'edge',
      Array.from({ length: 29 }, (_, i) => bib(near, i / 28, 0.0018).toArray()),
      0.00136,
      [0, 0, 1],
    )
    for (let j = 1; j < 9; j++) {
      const p = bib(near, j / 10, 0.0017)
      stud(f, p.toArray(), j % 3 ? 0.00272 : 0.0048, 'gold')
    }
  }
  for (const s of symmetric) {
    const strap = (v, h, o = 0) => {
      const a = (0.962 + v * 0.092 + h * 0.043) * s
      const t = 4.88 + 2.05 * v
      const base = mid(wrap(Math.floor(t), a, 0.0041 + o), wrap(Math.ceil(t), a, 0.0041 + o), t % 1)
      base.x += 0.034 * (1 - v * 0.78) + 0.003 * h
      base.z += s * (0.029 * v + 0.019 * h + 0.016)
      base.y += 0.015 + 0.018 * v - 0.01 * h
      return base
    }
    f.grid('leather', 11, 6, (v, u) => strap(v, u * 2 - 1), { flip: s < 0 })
    for (let i of [-1, 1])
      line(
        f,
        'selvedge',
        Array.from({ length: 11 }, (_, j) => strap(j * 0.099, i, 0.002).toArray()),
        0.00129,
      )
    loop(f, [0.091, 0.078, 0.125 * s], 0.023, 0.687, 1, 0.00381, 'gold', [
      [0.414, 0, -0.838 * s],
      [-0.334, 0.86, 0],
    ])
    for (let j = 0; j < 3; j++) {
      let y = -0.085 + 0.052 * j
      const path = []
      for (let i = 0; i < 11; i++) {
        const a = (0.722 + 0.14 * i) * s
        path.push([
          (0.137 + 0.002 * j) * cos(a),
          y + 0.013 * sin(a * 2.3),
          s * (0.142 + 0.011 * j) * Math.abs(sin(a)),
          0.008,
        ])
      }
      line(f, 'leather', path, 0.008, [0, 1, 0], { n: 8 })
      stud(f, path[4].slice(0, 3), 0.011, 'gold')
    }
    for (let j = 0; j < 2; j++) {
      const a = (j - 0.5) * 0.55
      const path = Array.from({ length: 12 }, (_, i) => {
        const u = i / 11
        return [
          -0.119 + 0.013 * u + 0.044 * u * u,
          0.138 - u * 0.252,
          s * (0.131 - 0.094 * u + a * 0.043),
          0.012,
        ]
      })
      line(f, j === 0 ? 'leather' : 'bronze', path, 0.014)
    }
    f.joint('clavicle_' + side(s))
    f.oval('mail', [0, -0.012, 0.058 * s], [0.067, 0.063, 0.101], { ex: 0.862, n: 18, m: 10 })
    f.joint('chest')
  }
  f.joint('neck')
  f.loft(
    'mantle',
    [
      [-0.063, 0.104, 0.102, 0.005],
      [-0.04, 0.103, 0.108, 0.004],
      [-0.029, 0.102, 0.11, 0.004],
    ],
    { n: 36 },
  )
}
function wrapBand(f, s, y, r, w, tilt, material = 'leather', wide = 1) {
  f.loft(
    material,
    [
      [y, r * 0.955, r * 0.955 * wide],
      [y + 0.003, r, r * wide],
      [y + w - 0.003, r, r * wide],
      [y + w, r * 0.95, r * 0.96 * wide],
    ],
    {
      ex: 0.899,
      n: 28,
      warp: (p, a, i) => {
        p.y += p.x * tilt + 0.003 * sin(3 * a) + 0.002 * cos(4 * a + 0.27 * i)
      },
    },
  )
}
function sleeves(f, s) {
  const key = '_' + side(s),
    near = s > 0
  f.joint('upperarm' + key)
  armor(
    f,
    [
      [-0.341, 0.047],
      [-0.312, 0.049],
      [-0.293, 0.053],
      [-0.251, 0.057],
      [-0.21, 0.061],
      [-0.172, 0.067],
      [-0.126, 0.071],
      [-0.083, 0.072],
      [-0.055, 0.078],
      [0.003, 0.079],
      [0.049, 0.065],
      [0.076, 0.038],
    ],
    {
      metal: 'canvas',
      n: 32,
      pleats: 9,
      groove: 0.034,
      edge: 0,
      tint: 0.86,
      warp: (p, a, i) => (p.y += 0.008 * sin(3 * a + i * 0.9)),
    },
  )
  for (let j = 0; j < 6; j++) {
    const y = -0.269 + 0.031 * j,
      r = 0.057 + j * 0.0034
    f.loft(
      'canvas',
      [
        [y, r],
        [y + 0.007, r + 0.005],
        [y + 0.017, r + 0.006],
        [y + 0.036, r],
      ],
      {
        n: 32,
        warp: (p, a, i) => {
          p.y += 0.01 * sin(a + 0.76 * j) + 0.004 * cos(3 * a + 0.8 * i) - 0.18 * p.x
          p.x *= 1 + 0.033 * cos(a * 6 + 0.76 * i)
        },
        tint: (u, v) => 0.675 + 0.24 * sin(u * PI) + 0.075 * cos(PI * 8 * v),
      },
    )
  }
  for (let j = 0; j < 2; j++) {
    const y = -0.204 + 0.034 * j
    wrapBand(f, s, y, 0.071 + 0.004 * j, 0.018, j ? 0.18 : -0.196, j && near ? 'bronze' : 'mantle', 0.97)
  }
  wrapBand(f, s, -0.11, 0.079, 0.029, -0.21, 'leather')
  f.oval('mantle', [0, 0.005, s * 0.009], [0.088, 0.078, 0.076], { m: 13, n: 22 })
  if (!near) {
    for (let j = 0; j < 3; j++) {
      wrapBand(
        f,
        s,
        -0.089 + j * 0.029,
        0.082 + 0.002 * j,
        0.031,
        0.169,
        j === 0 ? 'leather' : 'weave',
        0.969,
      )
    }
    const g = armor(
      f,
      [
        [-0.036, 0.094, 0.089, 0, 0.005 * s],
        [0.005, 0.096, 0.09, 0, 0.005 * s],
        [0.045, 0.085, 0.08],
        [0.073, 0.059, 0.055],
        [0.09, 0.013, 0.015],
      ],
      {
        n: 27,
        metal: 'mantle',
        edge: 1,
        pleats: 7,
        groove: 0.013,
        tint: 0.828,
        warp: (p, a, i) => (p.y -= 0.033 * Math.max(0, s * sin(a)) ** 2 * (1 - i / 4)),
      },
    )
    line(
      f,
      'bronze',
      Array.from({ length: 5 }, (_, j) => g(j, s * PI * 0.5, 0.003).toArray()),
      0.007,
    )
    stud(f, [0.006, -0.016, 0.092 * s], 0.009, 'edge')
  } else {
    armor(
      f,
      [
        [-0.06, 0.088, 0.077, 0, 0.018],
        [-0.045, 0.092, 0.084, 0, 0.014],
        [0.011, 0.093, 0.086, 0, 0.012],
      ],
      {
        n: 29,
        metal: 'mantle',
        edge: 1,
        warp: (p, a, i) => (p.y -= 0.054 * Math.max(0, sin(a)) ** 4 * (1 - i / 2)),
      },
    )
    const p = armor(
      f,
      [
        [-0.027, 0.097, 0.082, 0, 0.015],
        [-0.023, 0.103, 0.087, 0, 0.016],
        [0.012, 0.101, 0.086, 0, 0.02],
        [0.043, 0.092, 0.082, 0, 0.02],
        [0.075, 0.072, 0.064, 0, 0.018],
        [0.089, 0.045, 0.04, 0, 0.009],
        [0.094, 0.008, 0.009],
      ],
      {
        n: 46,
        metal: 'bronze',
        groove: 0.011,
        edge: 1,
        warp: (q, a, i) => {
          q.y -= 0.046 * Math.max(0, sin(a)) ** 4 * (1 - i / 6) ** 2 + 0.018 * sin(2 * a)
        },
      },
    )
    line(
      f,
      'edge',
      Array.from({ length: 33 }, (_, i) => p(1, (PI * i) / 32, 0.00155).toArray()),
      0.00188,
      [0, 1, 0],
    )
    for (let d of [-1, 1]) {
      const angle = (j) => PI / 2 + d * (0.886 - 0.067 * j)
      line(
        f,
        'gold',
        Array.from({ length: 7 }, (_, j) => p(j, angle(j), 0.0034).toArray()),
        0.0039,
      )
      for (let j = 1; j < 5; j++) stud(f, p(j, angle(j), 0.005).toArray(), 0.0046)
    }
    for (let j = -2; j <= 2; j++) {
      const a = PI * 0.5 + j * 0.293
      const pt = (i, d) => p(i, a, d).toArray()
      const tip = p(0, a, 0.009)
      tip.y -= 0.014 + 0.017 * (1 - Math.abs(j) * 0.5)
      feather(
        f,
        pt(4, 0.005),
        pt(2, 0.016),
        tip.toArray(),
        0.013,
        [cos(a), 0.14, sin(a)],
        j % 2 ? 'gold' : 'bronze',
        'edge',
      )
    }
    stud(f, [0.014, 0.057, 0.102], 0.011, 'gold')
    stud(f, [0.015, 0.059, 0.108], 0.006, 'edge')
  }
  f.joint('lowerarm' + key)
  f.oval('mantle', [-0.014, -0.001, 0.006 * s], [0.048, 0.056, 0.049], { n: 22, m: 10 })
  armor(
    f,
    [
      [-0.342, 0.028],
      [-0.295, 0.038],
      [-0.255, 0.041],
      [-0.139, 0.053],
      [-0.073, 0.058],
      [-0.031, 0.054],
      [0.008, 0.044],
    ],
    {
      n: 31,
      ex: 0.878,
      metal: 'mantle',
      edge: 0,
      pleats: 7,
      groove: 0.014,
    },
  )
  for (let j = 0; j < 9; j++) {
    const y = -0.288 + 0.024 * j,
      r = 0.042 + 0.00276 * j
    wrapBand(
      f,
      s,
      y,
      r,
      0.03,
      0.147 * cos(1.226 * j),
      j < 1 ? 'leather' : j === 8 ? 'bronze' : 'mantle',
      0.944,
    )
  }
  for (const y of [-0.299, -0.26, -0.102, -0.076]) {
    const r = 0.044 + (0.018 * (y + 0.296)) / 0.225
    wrapBand(
      f,
      s,
      y,
      r + 0.001,
      0.012,
      y > -0.12 ? -0.22 : 0.14,
      y === -0.076 || y === -0.299 ? 'gold' : 'leather',
    )
  }
  const band = (u, v, d = 0) => {
    const a = PI * 0.5 + (v - 0.5) * 2.251,
      r = 0.044 + 0.02 * u + d
    return V(r * cos(a), -0.268 + 0.188 * u + 0.054 * u ** 3 * sin(PI * v) ** 2, s * r * sin(a))
  }
  f.grid(near ? 'leather' : 'bronze', 13, 17, (u, v) => band(u, v, 0.0023), { flip: !near, tint: 0.921 })
  for (const v of [0, 1])
    line(
      f,
      'gold',
      Array.from({ length: 13 }, (_, j) => band(j / 12, v, 0.0038).toArray()),
      0.00204,
    )
  line(
    f,
    'gold',
    Array.from({ length: 21 }, (_, j) => band(1, j / 20, 0.004).toArray()),
    0.00239,
    [0, 1, 0],
  )
  if (near) {
    for (let j = 0; j < 7; j++) {
      for (const d of symmetric) {
        const pt = band(0.136 + j * 0.103, 0.5 + d * 0.121, 0.0042)
        stud(f, pt.toArray(), 0.004, 'gold')
        if (d === 1)
          line(
            f,
            'gold',
            [pt.toArray(), band(0.173 + j * 0.103, 0.5 - d * 0.117, 0.0078).toArray()],
            0.0011,
          )
      }
    }
  } else
    feather(
      f,
      band(0.932, 0.5, 0.004).toArray(),
      band(0.53, 0.5, 0.009).toArray(),
      band(0.083, 0.5, 0.005).toArray(),
      0.013,
      [0, 0, s],
      'gold',
      'edge',
    )
  hand(f, s)
}

function skirts(f, s) {
  const ribbon = (u, v, layer = 0) => {
    const a = 0.341 + (2.63 - 0.246 * u) * v + 0.323 * u
    const r =
      0.112 + 0.028 * u + 0.021 * cos(6 * PI * v + 1.9 * u) * u + 0.006 * cos(13 * PI * v - 2 * u) + layer
    const z =
      0.086 +
      0.027 * u -
      0.012 * u * u +
      0.019 * cos(6 * PI * v + u) * u +
      0.006 * cos(12 * PI * v) +
      layer
    const y =
      -0.011 -
      0.48 * u +
      0.134 * u * Math.abs(v - 0.634) +
      0.022 * sin(3 * a) +
      0.012 * u * u * sin(5 * a)
    return V(r * cos(a) - 0.063 * u, y, s * (z * sin(a) + 0.029 + 0.013 * u))
  }
  f.grid('weave', 24, 42, (u, v) => ribbon(u, v), {
    flip: s > 0,
    tint: (u, v) => 0.621 + 0.316 * u + 0.112 * sin(6 * PI * v),
  })
  for (let v of [0.063, 0.897]) {
    const path = Array.from({ length: 31 }, (_, j) => ribbon(j / 30, v, 0.0014).toArray())
    line(f, 'gold', path, 0.00143, [1, 0.24, s])
  }
  for (let u of [0.925, 0.978]) {
    const path = Array.from({ length: 39 }, (_, j) => ribbon(u, j / 38, 0.0016).toArray())
    line(f, u === 0.925 ? 'selvedge' : 'leather', path, u === 0.925 ? 0.00168 : 0.003, [0, 1, 0])
  }
  const flap = (u, v, d = 0) => {
    const w = v * 0.923 + 0.03,
      a = ribbon(0.021 + 0.61 * u, w, 0.0054 + d)
    a.y += 0.066 * cos(2 * PI * v) * u
    return a
  }
  f.grid('mantle', 20, 38, (u, v) => flap(u, v), {
    flip: s > 0,
    tint: (u, v) => 0.791 + 0.174 * sin(7 * PI * v),
  })
  for (const u of [0.932, 0.99])
    line(
      f,
      u > 0.95 ? 'leather' : 'gold',
      Array.from({ length: 37 }, (_, j) => flap(u, j / 36, 0.0019).toArray()),
      0.00261,
      [0, 1, 0],
    )
  for (let j = 0; j < 9; j++) stud(f, flap(0.907, 0.092 + 0.103 * j, 0.0037).toArray(), 0.0031, 'gold')
}

function gaiters(f, s) {
  const k = '_' + side(s)
  f.joint('thigh' + k)
  f.loft(
    'plumes',
    [
      [-0.474, 0.047],
      [-0.401, 0.056],
      [-0.335, 0.065, 0.059],
      [-0.263, 0.071, 0.066],
      [-0.19, 0.083, 0.075],
      [-0.077, 0.091, 0.078],
      [0.01, 0.086, 0.077],
      [0.043, 0.066, 0.057],
    ],
    {
      n: 31,
      ex: 0.877,
      warp: (p, a, i) => {
        p.x *= 1 + 0.029 * sin(5 * a + i)
        p.y += 0.008 * sin(4 * a + 0.8 * i)
      },
    },
  )
  skirts(f, s)
  const sash = (t, v, d = 0) => {
    const u = t * (0.925 + 0.041 * s + 0.027 * cos(4 * PI * v))
    const a = (v - 0.69) * 1.26 - 0.095 * u
    const ripple = sin(3 * PI * v + 2 * u)
    const r = 0.112 - 0.022 * u + 0.012 * (1 - u) ** 4 + 0.005 * ripple
    const z = -0.047 + 0.058 * mix(-1, 1, v) + 0.037 * u + 0.018 * u * sin(2 * PI * v + 0.75 * u)
    const x = r * cos(a) + 0.008 * sin(PI * v) + 0.003 * u + d
    const y =
      0.003 -
      (0.301 + 0.028 * s + 0.054 * v) * u +
      0.013 * (1 - u) * cos(v * PI) +
      0.0028 * sin(v * PI * 17) * u ** 7
    return V(x, y, s * z)
  }
  const weights = (t) => ['pelvis', 'thigh' + k, smooth(0, 0.305, t)]
  f.grid('canvas', 19, 32, (t, v) => sash(t, v), {
    pointWeight: weights,
    flip: s > 0,
    tint: (u, v) => 0.49 + 0.235 * u + 0.103 * sin(PI * 3 * v + 2 * u),
  })
  for (const v of [0.078, 0.916]) {
    for (const d of [0, 0.04]) {
      f.grid(
        d ? 'gold' : 'weave',
        19,
        3,
        (t, q) => sash(t, v + (v > 0.5 ? -1 : 1) * (d + q * (d ? 0.014 : 0.033)), 0.0013),
        { pointWeight: weights, flip: s > 0 === v < 0.5 },
      )
    }
  }
  for (const t of [0.895, 0.942]) {
    f.grid(
      t > 0.9 ? 'weave' : 'gold',
      2,
      32,
      (u, v) => sash(t + u * (t > 0.9 ? 0.019 : 0.007), v, 0.0014),
      { flip: s > 0 },
    )
  }
  for (let i = 0; i < 3; i++) {
    const y = -0.403 + i * 0.025
    wrapBand(
      f,
      s,
      y,
      0.062 + 0.004 * i,
      0.026,
      0.203 * sin(i * 1.47),
      i === 1 ? 'leather' : 'mantle',
      0.917,
    )
  }
  f.joint('calf' + k)
  f.oval('mantle', [0.007, -0.004, 0], [0.061, 0.071, 0.056], { n: 24, m: 10 })
  armor(
    f,
    [
      [-0.436, 0.038, 0.037],
      [-0.378, 0.042, 0.042, 0.002],
      [-0.331, 0.046, 0.044],
      [-0.275, 0.048, 0.046, -0.003],
      [-0.221, 0.055, 0.053, -0.007],
      [-0.151, 0.072, 0.062, -0.012],
      [-0.08, 0.067, 0.061, -0.007],
      [-0.042, 0.058, 0.061],
    ],
    {
      n: 33,
      pleats: 9,
      metal: 'mantle',
      groove: 0.019,
      edge: 0,
    },
  )
  for (let i = 0; i < 5; i++) {
    const y = -0.421 + i * 0.026
    wrapBand(
      f,
      s,
      y,
      0.046 + 0.0024 * i,
      0.038,
      0.28 * sin(1.63 * i),
      i === 2 ? 'leather' : 'mantle',
      0.972,
    )
  }
  for (const i of [0, 1, 2]) {
    const y = -0.136 + i * 0.042
    wrapBand(
      f,
      s,
      y,
      0.077 - 0.0054 * i,
      0.035,
      i === 2 ? 0.32 : -0.21,
      i === 0 ? 'leather' : 'mantle',
      0.911,
    )
    stud(f, [0.031, y + 0.011, s * (0.063 - i * 0.004)], 0.0058, 'gold')
  }
  const knee = (u, v, d = 0) => {
    const a = (v - 0.5) * 2.063
    const y = 0.054 - 0.136 * u + 0.029 * (1 - 2 * u) * sin(PI * v)
    return V(0.019 + (0.06 + d) * cos(a), y, (0.07 + d) * sin(a))
  }
  f.grid('leather', 9, 18, (u, v) => knee(u, v), { flip: true })
  for (const u of [0, 0.99])
    line(
      f,
      'gold',
      Array.from({ length: 18 }, (_, j) => knee(u, j / 17, 0.002).toArray()),
      0.00219,
      [0, 1, 0],
    )
  feather(f, [0.073, 0.05, 0], [0.099, -0.003, 0], [0.066, -0.104, 0], 0.018, [1, 0, 0], 'bronze', 'gold')
  f.joint('foot' + k)
  const curl = (p) => (p.y += Math.max(0, p.x - 0.127) ** 2 * 4.4)
  f.loft(
    'rubber',
    [
      [-0.089, 0.126, 0.054, 0.052],
      [-0.082, 0.14, 0.061, 0.055],
      [-0.066, 0.142, 0.062, 0.055],
    ],
    { n: 30, ex: 0.614, warp: curl },
  )
  f.loft(
    'mantle',
    [
      [-0.068, 0.142, 0.063, 0.055],
      [-0.054, 0.138, 0.061, 0.054],
      [-0.037, 0.119, 0.058, 0.046],
      [-0.014, 0.086, 0.053, 0.006],
      [0.014, 0.064, 0.051],
      [0.064, 0.046, 0.047],
    ],
    { n: 32, ex: 0.65, warp: curl },
  )
  for (let i = 0; i < 4; i++) {
    const u = i / 3,
      x = 0.122 - 0.082 * u
    line(
      f,
      'leather',
      Array.from({ length: 13 }, (_, j) => [
        x,
        -0.064 + (0.032 + 0.044 * u) * sin((j * PI) / 12) ** 0.6,
        (0.062 - 0.009 * u) * cos((j * PI) / 12),
      ]),
      0.0039,
      [1, 0, 0],
    )
  }
  f.ring('leather', [0.004, 0.009, 0], 0.061, 0.024, {
    n: 24,
    warp: (p) => {
      p.y -= 0.38 * p.x
      p.z *= 0.89
    },
  })
  stud(f, [0.026, -0.005, 0.049 * s], 0.006, 'edge')
}

export function buildWarden(rig, mats) {
  const f = new Forge(rig.list, mats)
  cuirass(f)
  for (const s of symmetric) {
    sleeves(f, s)
    gaiters(f, s)
  }
  mask(f)
  scarf(f, 1.028)
  return f.finish('Kestrel • Ash Warden', rig.skeleton, rig.model)
}
