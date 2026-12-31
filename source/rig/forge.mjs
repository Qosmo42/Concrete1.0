import * as T from 'three'
import { palette } from './textures.mjs'
import { V, Q, Y, PI, sin, cos, rx, add, sub, rot, cross, D, mix } from '../math.mjs'

const table = {
  shell: ['Porcelain', 0xe0d9c9, 0.24, 0.323],
  graphite: ['Carbon', 0x17212a, 0.56, 0.34],
  iron: ['Gunmetal', 0x374453, 0.72, 0.29],
  rubber: ['Grip', 0x131922, 0.08, 0.62],
  gold: ['Brass', 0xffc370, 0.88, 0.255],
  edge: ['Edge', 0xffdc99, 0.78, 0.18],
  glass: ['Visor', 0x0c1116, 0.679, 0.143],
  blade: ['Blue steel', 0x33415d, 0.76, 0.19],
  silk: ['Vermilion', 0xcb1c07, 0.069, 0.58],
  core: ['Phosphor', 0xffd986, 0.07, 0.29],
  string: ['Bowstring', 0xffe1af, 0.14, 0.53],
}
const heraldry = {
  shell: ['Burnished steel', 0x839198, 0.76, 0.353],
  graphite: ['Blackened steel', 0x252933, 0.67, 0.468],
  iron: ['Tempered iron', 0x52565f, 0.81, 0.37],
  rubber: ['Oiled hide', 0x3c2927, 0.04, 0.72],
  gold: ['Old gold', 0xbc7a38, 0.79, 0.315],
  edge: ['Polished electrum', 0xeabf77, 0.78, 0.215],
  glass: ['Visor', 0x08080c, 0.04, 0.86],
  blade: ['Damascus', 0x878b94, 0.84, 0.26],
  silk: ['Cochineal', 0xb10f05, 0.025, 0.728],
  core: ['Fire opal', 0xff9746, 0.36, 0.21],
  plumes: ['Raven blue', 0x15202b, 0.36, 0.58],
  trim: ['Ivory', 0xd3bc98, 0.49, 0.407],
  mail: ['Mail', 0x413b37, 0.57, 0.558],
  weave: ['Velvet', 0x63110d, 0.07, 0.69],
  leather: ['Leather', 0x74402a, 0.035, 0.719],
  enamel: ['Oxide', 0x93051d, 0.227, 0.154],
  bronze: ['Chased bronze', 0xac8646, 0.673, 0.38],
  breast: ['Kestrel relief', 0xb89357, 0.68, 0.38],
  canvas: ['Linen', 0x9a8975, 0.011, 0.827],
  mantle: ['Russet calfskin', 0x40251c, 0.162, 0.614],
  selvedge: ['Flax cord', 0xe5b978, 0.28, 0.51],
}
export function materials(skin = 'dummy') {
  const result = {}
  for (const [key, [name, color, metalness, roughness]] of Object.entries(
    skin === 'warden' ? { ...table, ...heraldry } : table,
  )) {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness, vertexColors: true, name })
    if (skin === 'dummy' && key === 'blade') {
      m.emissive.set(0x172743)
      m.emissiveIntensity = 0.36
    }
    if (key === 'silk') {
      m.emissive.set(0x941902)
      m.emissiveIntensity = 0.125
    }
    if (key === 'core') {
      m.emissive.set(0xffb741)
      m.emissiveIntensity = 3.21
    }
    if (['silk', 'string'].includes(key)) m.side = T.DoubleSide
    if (skin === 'warden') {
      if (key === 'core') {
        m.emissive.set(0xff6b0b)
        m.emissiveIntensity = 2.55
      }
      if (key === 'enamel') {
        m.emissive.set(0x9e0a04)
        m.emissiveIntensity = 0.56
      }
      if (key === 'silk') m.emissiveIntensity = 0.054
      if (
        [
          'weave',
          'shell',
          'iron',
          'plumes',
          'trim',
          'leather',
          'enamel',
          'canvas',
          'mantle',
          'bronze',
          'breast',
          'mail',
        ].includes(key)
      )
        m.side = T.DoubleSide
    }
    result[key] = m
  }
  return result
}
const power = (v, n) => Math.sign(v) * Math.abs(v) ** n
export class Forge {
  constructor(bones, materials) {
    this.bones = bones
    this.materials = materials
    this.id = new Map(bones.map((b, i) => [b.name, i]))
    this.matrices = bones.map((b) => b.matrixWorld.clone())
    this.batches = new Map()
    this.maps = palette(materials.enamel ? 'warden' : 'dummy')
    this.joint(bones[0].name)
  }
  joint(name) {
    if (!this.id.has(name)) throw Error('Missing joint ' + name)
    this.j = this.id.get(name)
    return this
  }
  grid(
    mat,
    rows,
    cols,
    fn,
    { wrap = false, flip = false, tint = 1, pointWeight = null, coords = null } = {},
  ) {
    if (!this.batches.has(mat)) {
      if (!this.materials[mat]) throw Error('Missing material ' + mat)
      this.batches.set(mat, { p: [], c: [], j: [], w: [], i: [], uv: [], seams: [] })
    }
    const { p, c, j, w, i, uv, seams } = this.batches.get(mat)
    const base = p.length / 3,
      n = cols + 1
    for (let a = 0; a <= rows; a++) {
      for (let b = 0; b < n; b++) {
        const u = a / rows,
          v = b / cols
        const local = fn(u, v, a, b)
        const joint = this.bones[this.j].name
        if (this.materials.breast && joint === 'head') {
          local.x *= 0.837
          local.y = (local.y - 0.056) * 0.874 + 0.056
          local.z *= 0.891
        }
        if (this.materials.breast && mat === 'silk' && joint === 'neck') {
          local.x *= 0.933
          local.y = 0.876 * local.y + 0.009
          local.z *= 0.952
        }
        const pos = local.applyMatrix4(this.matrices[this.j])
        let l = typeof tint === 'function' ? tint(u, v, a, b) : tint
        if (this.maps.shell[0] === 'porcelain' && mat === 'shell' && typeof l === 'number') {
          const edge = rows > 2 ? Math.min(1, Math.min(a, rows - a) * 0.765) : 1
          const tone =
            (0.684 + 0.31 * edge) * (0.944 + 0.026 * cos(2 * PI * v) + 0.019 * sin(6 * PI * v + u * 4))
          l = [l * tone, l * tone * (0.969 + 0.032 * edge), l * tone * (0.931 + 0.069 * edge)]
        }
        if (typeof l === 'number') c.push(l, l, l)
        else c.push(...l)
        p.push(pos.x, pos.y, pos.z)
        const wg = pointWeight?.(u, v, a, b)
        if (wg) {
          const [n0, n1, t] = wg
          j.push(this.id.get(n0), this.id.get(n1), 0, 0)
          w.push(1 - t, t, 0, 0)
        } else {
          j.push(this.j, 0, 0, 0)
          w.push(1, 0, 0, 0)
        }
        if (a < rows && b < cols) {
          const x = base + a * n + b,
            y = base + a * n + ((b + 1) % n)
          if (flip) i.push(x, y, x + n, x + n, y, y + n)
          else i.push(x, x + n, y, x + n, y + n, y)
        }
      }
    }
    const distance = (a, b) => {
      const v = 3 * (base + a),
        w = 3 * (base + b)
      return Math.hypot(p[v] - p[w], p[v + 1] - p[w + 1], p[v + 2] - p[w + 2])
    }
    const scale = this.maps[mat]?.[1] || 0.245,
      vertical = [0]
    let width = 0
    for (let a = 0; a <= rows; a++) {
      let w = 0,
        h = 0
      for (let b = 1; b < n; b++) {
        const ix = a * n + b
        w += distance(ix, ix - 1)
        if (a) h += distance(ix, ix - n)
      }
      if (wrap) seams.push([base + a * n, base + a * n + cols])
      width = Math.max(w, width)
      if (a) vertical.push(vertical[a - 1] + h / cols)
    }
    let across = wrap ? Math.max(1, Math.round(width / scale)) : width / scale
    const joint = this.bones[this.j].name
    const start =
      mat === 'iron' && joint.startsWith('upperarm')
        ? 0.5 + (joint.endsWith('l') ? 1 : -1) * 0.25 * across
        : 0.5
    const length = vertical[rows]
    const alongX = mat === 'blade' || (mat === 'silk' && !wrap) || (mat === 'gold' && length > width)
    for (let a = 0; a <= rows; a++)
      for (let b = 0; b <= cols; b++) {
        const x = start + (across * b) / cols,
          y = (mat === 'iron' ? 0.74 : 0.5) + (vertical[a] - 0.5 * length) / scale
        if (coords) uv.push(...coords(a / rows, b / cols))
        else if (mat === 'blade' && !wrap)
          uv.push(p[(base + a * n + b) * 3] / scale, 0.5 + p[(base + a * n + b) * 3 + 1] / scale)
        else if (alongX) uv.push(y, 1 - x)
        else uv.push(x, y)
      }
  }
  loft(mat, profile, opt = {}) {
    const { n = 20, center = [0, 0, 0], q = Q(), ex = 1, from = 0, to = 360, warp, cap = true } = opt
    const wrap = to - from >= 359.999
    const offset = V(...center)
    const sample = (row, v, a, b) => {
      const [h, d, z = d, cx = 0, cz = 0, k = ex] = row
      const angle = mix(from, to, v) * D
      const pt = V(cx + d * power(cos(angle), k), h, cz + z * power(sin(angle), k))
      if (warp) warp(pt, angle, a, b)
      return pt.applyQuaternion(q).add(offset)
    }
    this.grid(mat, profile.length - 1, n, (u, v, a, b) => sample(profile[a], v, a, b), { ...opt, wrap })
    if (cap && wrap) {
      for (const a of [0, profile.length - 1]) {
        const r = profile[a]
        if (r[1] < 0.00001) continue
        const mid = V(r[3] || 0, r[0], r[4] || 0)
          .applyQuaternion(q)
          .add(offset)
        this.grid(mat, 1, n, (u, v, _, b) => (u ? sample(r, v, a, b) : mid.clone()), {
          ...opt,
          wrap,
          flip: a > 0,
        })
      }
    }
  }
  oval(mat, center, radius, opt = {}) {
    const [a, b = a, c = a] = radius,
      m = opt.m || 10
    const profile = Array.from({ length: m + 1 }, (_, i) => {
      const ang = (i / m - 0.5) * PI
      return [b * sin(ang), a * cos(ang), c * cos(ang)]
    })
    this.loft(mat, profile, { n: 16, cap: false, center, ...opt })
  }
  ring(mat, center, rad, thickness, opt = {}) {
    const f = thickness / 2,
      r = rad,
      e = Math.min(0.003, rad * 0.12, f * 0.53)
    this.loft(
      mat,
      [
        [-f, r - e],
        [-f + e, r],
        [f - e, r],
        [f, r - e],
      ],
      { n: 16, center, ...opt },
    )
  }
  pin(center, r, s = 1, opt = {}) {
    const { q = rx(s * 90), depth = 1, slit = false } = opt
    const point = (dy) => add(V(...center), rot(Y, q), dy * depth).toArray()
    this.ring('graphite', center, r * 1.1, 0.012 * depth, { n: 20, q })
    this.ring('gold', point(0.007), r, 0.011 * depth, { n: 24, q })
    this.ring('edge', point(0.012), r * 0.8, 0.005 * depth, { n: 20, q })
    this.ring('gold', point(0.014), r * 0.7, 0.004 * depth, { n: 20, q })
    if (slit) this.oval('graphite', point(0.016), [r * 0.67, 0.001, r * 0.065], { q, n: 8, m: 4 })
  }
  sweep(mat, points, normal = [0, 0, 1], opt = {}) {
    const vectors = points.map((p) => V(...p))
    const ref = V(...normal).normalize()
    const rings = vectors.map((p, i) => {
      const tangent = sub(
        vectors[Math.min(i + 1, points.length - 1)],
        vectors[Math.max(i - 1, 0)],
      ).normalize()
      const x = cross(tangent, ref).normalize(),
        z = cross(x, tangent).normalize()
      const r = points[i][3],
        d = points[i][4] ?? r
      return [p, x.multiplyScalar(r), z.multiplyScalar(d)]
    })
    this.grid(
      mat,
      points.length - 1,
      opt.n || 10,
      (_, v, a) => {
        const [p, x, z] = rings[a]
        return add(add(p, x, power(cos(2 * PI * v), opt.ex || 1)), z, power(sin(2 * PI * v), opt.ex || 1))
      },
      { wrap: true, ...opt },
    )
  }
  finish(name, skeleton, parent) {
    const pp = [],
      cc = [],
      jj = [],
      ww = [],
      ii = [],
      uu = [],
      seam = [],
      mats = []
    const geo = new T.BufferGeometry()
    function push(a, b) {
      for (const v of b) a.push(v)
    }
    for (const [k, { p, c, j, w, i, uv, seams }] of this.batches) {
      const base = pp.length / 3
      geo.addGroup(ii.length, i.length, mats.length)
      for (const v of i) ii.push(v + base)
      push(pp, p)
      push(cc, c)
      push(jj, j)
      push(ww, w)
      mats.push(this.materials[k])
      push(uu, uv)
      for (const [a, b] of seams) seam.push([base + a, base + b])
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(pp, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(cc, 3))
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(jj, 4))
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute(ww, 4))
    if (uu.length) geo.setAttribute('uv', new T.Float32BufferAttribute(uu, 2))
    geo.setIndex(ii)
    geo.computeVertexNormals()
    const normals = geo.attributes.normal
    const normal = V(),
      extra = V()
    for (const [a, b] of seam) {
      normal.fromBufferAttribute(normals, a).add(extra.fromBufferAttribute(normals, b)).normalize()
      normals.setXYZ(a, normal.x, normal.y, normal.z)
      normals.setXYZ(b, normal.x, normal.y, normal.z)
    }
    for (let i = 0; i < normals.count; i++) {
      if (!normals.getX(i) && !normals.getY(i) && !normals.getZ(i)) normals.setXYZ(i, 0, 1, 0)
    }
    const skin = new T.SkinnedMesh(geo, mats)
    skin.name = name
    skin.frustumCulled = false
    skin.castShadow = true
    skin.receiveShadow = true
    parent.add(skin)
    skin.bind(skeleton, new T.Matrix4())
    return skin
  }
}
