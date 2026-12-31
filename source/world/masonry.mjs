import * as T from 'three'
import { V, X, Y, Q, add, sub, cross, mix, PI, cos, sin } from '../math.mjs'
import { random } from './noise.mjs'

export function mason(seed = 94) {
  const r = random(seed),
    stores = new Map(),
    tau = PI * 2
  let color = 0x54525a,
    channel = 'stone',
    intensity = 1
  const lookup = new Map()
  const pigment = (c) => {
    if (!lookup.has(c)) lookup.set(c, new T.Color(c))
    return lookup.get(c)
  }
  function set(material, c, k = 1) {
    color = c
    channel = material
    intensity = k
    if (!stores.has(channel)) stores.set(channel, { p: [], n: [], c: [] })
  }
  function tri(a, b, c, ia = 1, ib = 1, ic = 1) {
    const out = stores.get(channel),
      n = cross(sub(b, a), sub(c, a)).normalize(),
      tone = pigment(color)
    if (n.lengthSq() < 0.5) return
    function vertex(p, i) {
      const k = i * intensity
      out.p.push(p.x, p.y, p.z)
      out.n.push(n.x, n.y, n.z)
      out.c.push(tone.r * k, tone.g * k, tone.b * k)
    }
    vertex(a, ia)
    vertex(b, ib)
    vertex(c, ic)
  }
  function quad(a, b, c, d, ia = 1, ib = 1, ic = 1, id = 1) {
    tri(a, b, d, ia, ib, id)
    tri(d, b, c, id, ib, ic)
  }
  function course(a, b, ia, ib) {
    for (let j = 0; j < a.length; j++) {
      const next = (j + 1) % a.length
      quad(a[j], b[j], b[next], a[next], ia, ib, ib, ia)
    }
  }
  function slab(points, top, thickness, bevel = 0.014, wear = 0.006, slope = 0) {
    const n = points.length,
      x = points.reduce((x, p) => x + p[0] / n, 0),
      z = points.reduce((z, p) => z + p[1] / n, 0)
    const at = V(x, top, z)
    const ledge = [],
      bottom = [],
      inside = [],
      rim = []
    const ax = (r() - 0.5) * slope,
      az = (r() - 0.5) * slope
    for (let j = 0; j < n; j++) {
      const p = points[j],
        u = p[0] - x,
        v = p[1] - z
      const a = (r() - 0.5) * wear,
        b = (r() - 0.5) * wear,
        t = top + u * ax + v * az
      const norm = Math.sqrt(u * u + v * v)
      const offset = (bevel * (0.67 + 0.66 * r())) / Math.max(0.001, norm)
      const inner = offset * 2.2
      const q = V(p[0] + a, t - bevel * (0.69 + r() * 0.88), p[1] + b)
      ledge.push(q)
      bottom.push(V(q.x, top - thickness, q.z))
      rim.push(V(q.x - u * offset, t - wear * r() * 0.22, q.z - v * offset))
      inside.push(V(p[0] - u * inner, t + (r() - 0.5) * wear * 0.25, p[1] - v * inner))
    }
    course(bottom, ledge, 0.21, 0.54)
    course(ledge, rim, 0.51, 0.81)
    course(rim, inside, 0.78, 1)
    for (let j = 0; j < n; j++) tri(inside[j], at, inside[(j + 1) % n], 1, 0.995, 1)
  }
  function block(x, y, z, w, h, d, b = 0.018, angle = 0, wear = 0.005) {
    const W = w / 2,
      A = d / 2,
      j = Math.min(W * 0.23, A * 0.23, b * 0.91)
    const path = [
      [-W + j, -A],
      [W - j, -A],
      [W, -A + j],
      [W, A - j],
      [W - j, A],
      [-W + j, A],
      [-W, A - j],
      [-W, -A + j],
    ]
    slab(
      path.map(([u, v]) => [x + u * cos(angle) - v * sin(angle), z + v * cos(angle) + u * sin(angle)]),
      y,
      h,
      b,
      wear,
      0.01,
    )
  }
  function polar(x, z, R, a) {
    return [x + R * cos(a), z + R * sin(a)]
  }
  function fan(x, y, z, r1, r2, start, stop, n, h, b, w) {
    const points = []
    for (let j = 0; j <= n; j++) points.push(polar(x, z, r2, mix(start, stop, j / n)))
    if (r1 <= 0.001) points.push([x, z])
    else for (let j = n; j >= 0; j--) points.push(polar(x, z, r1, mix(start, stop, j / n)))
    slab(points, y, h, b, w)
  }
  function lathe(x, y, z, profile, n = 18, rough = 0, a0 = 0) {
    let old = null,
      last = 1
    const noise = Array.from({ length: n }, () => r() - 0.5)
    for (const [h, radius, shade = 1, warp = 0] of profile) {
      const ring = []
      for (let i = 0; i < n; i++) {
        const a = a0 + (tau * i) / n
        const d = radius + rough * noise[i] + warp * cos(a * n * 0.5)
        ring.push(V(x + cos(a) * d, y + h + rough * (r() - 0.5), z + sin(a) * d))
      }
      if (old) course(old, ring, last, shade)
      old = ring
      last = shade
    }
  }
  function tube(path, radius = 0.014, n = 6, axis = Y) {
    let old = null,
      v1 = axis
    const p = path.map((a) => V(...a))
    for (let k = 0; k < p.length; k++) {
      const tangent = sub(p[Math.min(k + 1, p.length - 1)], p[Math.max(0, k - 1)]).normalize()
      const v0 = cross(tangent, Math.abs(tangent.dot(v1)) > 0.992 ? X : v1).normalize()
      v1 = cross(v0, tangent).normalize()
      const pts = []
      for (let i = 0; i < n; i++) {
        const a = (i * tau) / n,
          d = path[k][3] ?? radius
        pts.push(add(add(p[k], v0, d * cos(a)), v1, d * sin(a)))
      }
      if (old) course(old, pts, 1, 1)
      old = pts
    }
  }
  function torus(x, y, z, R, t, n = 48, qn = 6) {
    const path = []
    for (let i = 0; i <= n; i++) {
      const a = (tau * i) / n
      path.push([x + R * cos(a), y, z + R * sin(a)])
    }
    tube(path, t, qn)
  }
  const pebble = new T.IcosahedronGeometry(1, 0)
  const p = pebble.attributes.position
  function rock(x, y, z, s, d = s, h = s, yaw = r() * 7, angle = r() - 0.5) {
    const q = Q().setFromEuler(new T.Euler(angle, yaw, 0.28 * sin(13 * yaw), 'YXZ'))
    const scale = V(s, h, d),
      center = V(x, y, z)
    const pt = (j) => V().fromBufferAttribute(p, j).multiply(scale).applyQuaternion(q).add(center)
    for (let j = 0; j < p.count; j += 3) {
      const a = pt(j),
        b = pt(j + 1),
        c = pt(j + 2)
      const k = 0.83 + 0.32 * r()
      tri(a, b, c, k, k, k)
    }
  }
  function finish(group, materials) {
    for (const [kind, { p, n, c }] of stores) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
      geo.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
      geo.setAttribute('color', new T.Float32BufferAttribute(c, 3))
      geo.computeBoundingSphere()
      const mesh = new T.Mesh(geo, materials[kind])
      mesh.name = 'Cloister • ' + kind
      mesh.receiveShadow = true
      mesh.castShadow = !['floor', 'ash', 'flame'].includes(kind)
      group.add(mesh)
    }
    pebble.dispose()
    stores.clear()
  }
  return { r, tau, set, tri, quad, slab, block, fan, lathe, tube, torus, rock, finish }
}
