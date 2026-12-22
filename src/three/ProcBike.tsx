import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeBufferGeometries } from 'three-stdlib'
import type { Bike } from '@/catalog/fleet'

export interface BikeMaterials {
  frame: THREE.Material
  accent: THREE.Material
  rims: THREE.Material
  rubber: THREE.Material
  metal: THREE.Material
  dark: THREE.Material
}

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z)
const UP = new THREE.Vector3(0, 1, 0)

/** Cilindro de a hasta b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, r2 = r) {
  const len = a.distanceTo(b)
  const g = new THREE.CylinderGeometry(r2, r, len, 14, 1)
  const m = new THREE.Mesh(g, mat)
  m.position.copy(a).add(b).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize())
  return m
}

/** Tubo curvo por varios puntos. */
function bend(points: THREE.Vector3[], r: number, mat: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 40, r, 12, false), mat)
}

function ball(p: THREE.Vector3, r: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat)
  m.position.copy(p)
  return m
}

function wheel(c: THREE.Vector3, R: number, tire: number, spokes: number, mats: BikeMaterials, opts: { deep?: boolean; disc?: boolean; rotor?: boolean }) {
  const g = new THREE.Group()
  g.position.copy(c)
  const tireMesh = new THREE.Mesh(new THREE.TorusGeometry(R - tire / 2, tire / 2, 14, 72), mats.rubber)
  g.add(tireMesh)
  const depth = opts.deep ? 0.05 : 0.022
  const rimR = R - tire - depth / 2 + 0.004
  const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, depth / 2, 10, 72), mats.rims)
  rim.scale.z = 0.55
  g.add(rim)
  // filete de color en el rin
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(rimR + depth * 0.12, 0.0025, 6, 72), mats.accent)
  stripe.position.z = 0.0105
  g.add(stripe)
  if (opts.disc) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, 0.026, 64), mats.rims)
    d.rotation.x = Math.PI / 2
    g.add(d)
  } else {
    const parts: THREE.BufferGeometry[] = []
    const inner = rimR - depth / 2
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2
      const side = i % 2 ? 1 : -1
      const hub = V(Math.cos(a + 0.35 * side) * 0.024, Math.sin(a + 0.35 * side) * 0.024, side * 0.03)
      const end = V(Math.cos(a) * inner, Math.sin(a) * inner, 0)
      const len = hub.distanceTo(end)
      const sg = new THREE.CylinderGeometry(0.0011, 0.0011, len, 4, 1)
      const q = new THREE.Quaternion().setFromUnitVectors(UP, end.clone().sub(hub).normalize())
      sg.applyQuaternion(q)
      sg.translate((hub.x + end.x) / 2, (hub.y + end.y) / 2, (hub.z + end.z) / 2)
      parts.push(sg)
    }
    const merged = mergeBufferGeometries(parts)
    parts.forEach((p) => p.dispose())
    if (merged) g.add(new THREE.Mesh(merged, mats.metal))
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 18), mats.dark)
  hub.rotation.x = Math.PI / 2
  g.add(hub)
  if (opts.rotor) {
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.002, 40), mats.metal)
    rotor.rotation.x = Math.PI / 2
    rotor.position.z = -0.05
    g.add(rotor)
  }
  return g
}

/** Arma la bici completa a partir de la geometría del catálogo. */
export function buildBike(b: Bike, mats: BikeMaterials) {
  const geo = b.geo
  const root = new THREE.Group()
  const add = (o: THREE.Object3D) => {
    o.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) m.castShadow = m.receiveShadow = true
    })
    root.add(o)
  }
  const rad = (d: number) => (d * Math.PI) / 180
  const rr = geo.wheelRear ?? geo.wheel
  const fr = geo.wheel
  const bb = V(0, rr - geo.bbDrop)
  const rear = V(-Math.sqrt(Math.max(0.01, geo.chainstay ** 2 - geo.bbDrop ** 2)), rr)
  const sa = rad(geo.seatAngle)
  const ha = rad(geo.headAngle)
  const seatDir = V(-Math.cos(sa), Math.sin(sa))
  const seatTop = bb.clone().addScaledVector(seatDir, geo.seatTube)
  const headTop = V(bb.x + geo.reach, bb.y + geo.stack)
  const axis = V(Math.cos(ha), -Math.sin(ha))
  const headBot = headTop.clone().addScaledVector(axis, geo.headTube)
  const toAxle = (headBot.y - fr) / Math.sin(ha)
  const onAxis = headBot.clone().addScaledVector(axis, toAxle)
  const front = onAxis.clone().add(V(Math.sin(ha), Math.cos(ha)).multiplyScalar(geo.forkOffset))
  front.y = fr
  const t = geo.tube
  const F = mats.frame
  const zs = 0.055

  // ---- marco
  add(rod(headTop.clone().addScaledVector(axis, -0.02), headBot.clone().addScaledVector(axis, 0.02), t * 1.35, F))
  if (b.style === 'plegable') {
    add(bend([headBot.clone().addScaledVector(axis, -0.04), V(headBot.x - 0.2, headBot.y - 0.12), V(bb.x + 0.15, bb.y + 0.12), bb], t * 1.6, F))
    add(ball(V(headBot.x - 0.3, headBot.y - 0.19), t * 2.2, mats.dark))
  } else {
    if (b.style === 'baja') {
      add(bend([headBot.clone().addScaledVector(axis, -0.03), V(headBot.x - 0.12, headBot.y - 0.12), V(bb.x + 0.18, bb.y + 0.05), bb], t * 1.3, F))
      add(bend([headTop.clone().addScaledVector(axis, 0.05), V(headTop.x - 0.18, headTop.y - 0.2), bb.clone().addScaledVector(seatDir, geo.seatTube * 0.45)], t * 0.9, F))
    } else {
      add(rod(headBot.clone().addScaledVector(axis, -0.015), bb, t * (b.style === 'doble' ? 1.5 : 1.25), F))
      add(rod(headTop.clone().addScaledVector(axis, 0.02), seatTop.clone().addScaledVector(seatDir, -0.03), t * 0.95, F))
    }
    add(rod(bb, seatTop, t, F))
  }
  // vainas y tirantes
  for (const s of [-1, 1]) {
    add(rod(V(bb.x, bb.y, s * 0.03), V(rear.x, rear.y, s * zs), t * 0.6, F))
    if (b.style === 'doble') {
      const pivot = bb.clone().addScaledVector(seatDir, geo.seatTube * 0.55)
      add(rod(V(rear.x, rear.y, s * zs), V(pivot.x, pivot.y, s * 0.04), t * 0.65, F))
    } else {
      add(rod(V(rear.x, rear.y, s * zs), V(seatTop.x + 0.01, seatTop.y - 0.04, s * 0.022), t * 0.5, F))
    }
  }
  add(ball(bb, t * 1.5, F))
  if (b.style === 'doble' && b.suspension?.rear) {
    const top = bb.clone().addScaledVector(seatDir, geo.seatTube * 0.62)
    const low = bb.clone().lerp(headBot, 0.42)
    const len = top.distanceTo(low)
    const mid = low.clone().lerp(top, 0.55)
    add(rod(low, mid, 0.017, mats.dark))
    add(rod(mid, top, 0.022, mats.metal))
    // resorte
    const coil: THREE.Vector3[] = []
    const dir = top.clone().sub(low).normalize()
    const n1 = V(-dir.y, dir.x, 0)
    for (let i = 0; i <= 80; i++) {
      const u = i / 80
      const a = u * Math.PI * 2 * 9
      coil.push(low.clone().addScaledVector(dir, len * (0.15 + 0.6 * u)).addScaledVector(n1, Math.cos(a) * 0.026).add(V(0, 0, Math.sin(a) * 0.026)))
    }
    add(bend(coil, 0.0035, mats.accent))
    // balancín
    const pivot = bb.clone().addScaledVector(seatDir, geo.seatTube * 0.55)
    for (const s of [-1, 1]) add(rod(V(pivot.x, pivot.y, s * 0.04), V(top.x, top.y, s * 0.035), 0.012, F))
  }
  if (b.style === 'cargo') {
    const y = rr + 0.13
    const x0 = rear.x - 0.12
    const x1 = seatTop.x + 0.02
    for (const s of [-1, 1]) {
      add(rod(V(x0, y, s * 0.15), V(x1, y, s * 0.15), 0.012, mats.dark))
      add(rod(V(rear.x, rear.y, s * zs), V(rear.x + 0.02, y, s * 0.15), 0.01, mats.dark))
      add(rod(V(x0 + 0.05, y, s * 0.17), V(x0 + 0.05, y - 0.25, s * 0.2), 0.008, mats.dark))
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.02, 0.32), mats.accent)
    deck.position.set((x0 + x1) / 2, y + 0.016, 0)
    add(deck)
  }
  // batería y motor
  if (b.electric) {
    const a = headBot.clone().lerp(bb, 0.18)
    const c = headBot.clone().lerp(bb, 0.78)
    const box = new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(c), t * 2.2, t * 2.4), mats.dark)
    box.position.copy(a).add(c).multiplyScalar(0.5).add(V(0, t * 1.6))
    box.rotation.z = Math.atan2(c.y - a.y, c.x - a.x)
    add(box)
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 28), mats.dark)
    motor.rotation.x = Math.PI / 2
    motor.position.copy(bb).add(V(0.02, -0.01))
    add(motor)
  }

  // ---- horquilla
  const crown = headBot.clone().addScaledVector(axis, 0.03)
  if (b.suspension?.fork) {
    const travel = b.suspension.fork
    for (const s of [-1, 1]) {
      const top = V(crown.x, crown.y, s * 0.058)
      const end = V(front.x, front.y, s * 0.058)
      const mid = top.clone().lerp(end, Math.min(0.6, 0.25 + travel * 1.6))
      add(rod(top, mid, 0.017, mats.metal))
      add(rod(mid, end.clone().add(V(0, 0.015)), 0.022, F))
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 20, Math.PI), F)
    arch.rotation.y = Math.PI / 2
    arch.position.copy(crown.clone().lerp(front, 0.55))
    add(arch)
  } else {
    for (const s of [-1, 1]) {
      add(bend([V(crown.x, crown.y, s * 0.03), V(crown.x + (front.x - crown.x) * 0.35, crown.y + (front.y - crown.y) * 0.35, s * 0.05), V(front.x, front.y, s * 0.05)], t * 0.65, F))
    }
  }
  add(ball(crown, t * 1.4, F))

  // ---- tija y sillín
  const saddle = bb.clone().addScaledVector(seatDir, geo.saddle)
  add(rod(seatTop, saddle.clone().add(V(0, -0.03)), t * 0.62, b.style === 'doble' ? mats.dark : mats.metal))
  const seat = new THREE.Group()
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), mats.rubber)
  shell.scale.set(b.style === 'bmx' ? 0.1 : 0.13, 0.022, b.style === 'baja' ? 0.085 : 0.065)
  seat.add(shell)
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), mats.rubber)
  nose.scale.set(0.09, 0.018, 0.03)
  nose.position.x = 0.1
  seat.add(nose)
  const band = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), mats.accent)
  band.scale.set(0.135, 0.012, 0.066)
  band.position.y = -0.008
  seat.add(band)
  seat.position.copy(saddle)
  add(seat)

  // ---- potencia y manubrio
  const stemBase = headTop.clone().add(V(-0.005, 0.03))
  const riseUp = b.bars === 'bmx' ? 0.02 : b.bars === 'urbano' ? 0.09 : 0.025
  const stemEnd = stemBase.clone().add(V(b.bars === 'urbano' ? 0.04 : b.bars === 'bmx' ? 0.04 : 0.1, riseUp))
  add(rod(headTop, stemBase, t * 0.8, mats.dark))
  add(rod(stemBase, stemEnd, t * 0.8, mats.dark))
  if (b.style === 'plegable') add(rod(headTop, stemBase.clone().add(V(0, 0.25)), t, F))
  const c = b.style === 'plegable' ? stemEnd.clone().add(V(-0.02, 0.25)) : stemEnd
  const bar = (pts: THREE.Vector3[], mat: THREE.Material = mats.dark, r = 0.012) => add(bend(pts, r, mat))
  switch (b.bars) {
    case 'ruta':
    case 'pista':
    case 'gravel': {
      const w = b.bars === 'gravel' ? 0.23 : 0.2
      const drop = b.bars === 'pista' ? 0.16 : 0.13
      bar([V(c.x, c.y, -w), V(c.x, c.y, w)])
      for (const s of [-1, 1]) {
        const flare = b.bars === 'gravel' ? 0.05 : 0
        bar([V(c.x, c.y, s * w), V(c.x + 0.07, c.y - 0.01, s * w), V(c.x + 0.1, c.y - drop * 0.55, s * (w + flare * 0.5)), V(c.x + 0.05, c.y - drop, s * (w + flare)), V(c.x - 0.06, c.y - drop - 0.01, s * (w + flare))], mats.accent, 0.014)
        if (b.bars !== 'pista') {
          const hood = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.025), mats.dark)
          hood.position.set(c.x + 0.085, c.y + 0.01, s * w)
          add(hood)
        }
      }
      break
    }
    case 'crono': {
      bar([V(c.x, c.y, -0.2), V(c.x + 0.03, c.y, -0.1), V(c.x + 0.03, c.y, 0.1), V(c.x, c.y, 0.2)])
      for (const s of [-1, 1]) {
        bar([V(c.x, c.y, s * 0.2), V(c.x + 0.12, c.y - 0.01, s * 0.21)], mats.accent, 0.013)
        bar([V(c.x, c.y + 0.06, s * 0.055), V(c.x + 0.25, c.y + 0.065, s * 0.05), V(c.x + 0.32, c.y + 0.1, s * 0.045)], mats.accent, 0.011)
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.07), mats.rubber)
        pad.position.set(c.x - 0.02, c.y + 0.065, s * 0.065)
        add(pad)
        add(rod(V(c.x - 0.02, c.y + 0.005, s * 0.065), V(c.x - 0.02, c.y + 0.06, s * 0.065), 0.008, mats.dark))
      }
      break
    }
    case 'bmx': {
      for (const s of [-1, 1]) bar([V(c.x, c.y, s * 0.06), V(c.x - 0.03, c.y + 0.22, s * 0.12), V(c.x - 0.06, c.y + 0.23, s * 0.36)], mats.dark, 0.012)
      bar([V(c.x - 0.04, c.y + 0.13, -0.09), V(c.x - 0.04, c.y + 0.13, 0.09)], mats.dark, 0.01)
      for (const s of [-1, 1]) bar([V(c.x - 0.06, c.y + 0.23, s * 0.27), V(c.x - 0.06, c.y + 0.23, s * 0.38)], mats.accent, 0.017)
      break
    }
    case 'urbano': {
      bar([V(c.x - 0.14, c.y + 0.03, -0.3), V(c.x - 0.02, c.y + 0.01, -0.2), V(c.x, c.y, 0), V(c.x - 0.02, c.y + 0.01, 0.2), V(c.x - 0.14, c.y + 0.03, 0.3)])
      for (const s of [-1, 1]) bar([V(c.x - 0.1, c.y + 0.025, s * 0.26), V(c.x - 0.15, c.y + 0.032, s * 0.32)], mats.accent, 0.017)
      break
    }
    default: {
      const w = b.bars === 'riser' ? 0.39 : 0.36
      const rise = b.bars === 'riser' ? 0.03 : 0
      bar([V(c.x - 0.02, c.y + rise, -w), V(c.x, c.y + rise * 0.3, -0.1), V(c.x, c.y, 0), V(c.x, c.y + rise * 0.3, 0.1), V(c.x - 0.02, c.y + rise, w)])
      for (const s of [-1, 1]) bar([V(c.x - 0.02, c.y + rise, s * (w - 0.12)), V(c.x - 0.02, c.y + rise, s * w)], mats.accent, 0.017)
    }
  }

  // ---- transmisión
  const ringR = b.style === 'bmx' ? 0.06 : 0.1
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.006, 6, 48), mats.metal)
  ring.position.set(bb.x, bb.y, 0.075)
  add(ring)
  const ringFace = new THREE.Mesh(new THREE.CylinderGeometry(ringR * 0.9, ringR * 0.9, 0.004, 40), mats.dark)
  ringFace.rotation.x = Math.PI / 2
  ringFace.position.set(bb.x, bb.y, 0.072)
  add(ringFace)
  const cogR = b.style === 'bmx' ? 0.025 : 0.045
  const cog = new THREE.Mesh(new THREE.CylinderGeometry(cogR, cogR * 0.6, 0.03, 24), mats.metal)
  cog.rotation.x = Math.PI / 2
  cog.position.set(rear.x, rear.y, 0.07)
  add(cog)
  add(rod(V(bb.x, bb.y + ringR, 0.075), V(rear.x, rear.y + cogR, 0.075), 0.004, mats.dark))
  add(rod(V(bb.x, bb.y - ringR, 0.075), V(rear.x, rear.y - cogR, 0.075), 0.004, mats.dark))
  const crankL = b.style === 'bmx' ? 0.175 : b.id === 'mini-16' ? 0.11 : 0.17
  for (const [s, a] of [[1, -0.9], [-1, Math.PI - 0.9]] as const) {
    const end = V(bb.x + Math.cos(a) * crankL, bb.y + Math.sin(a) * crankL, s * 0.09)
    add(rod(V(bb.x, bb.y, s * 0.085), end, 0.011, mats.dark))
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.015, 0.1), mats.dark)
    pedal.position.copy(end).add(V(0, 0, s * 0.055))
    add(pedal)
  }

  // ---- ruedas
  const rotor = !['pista-fix', 'bmx-park', 'urbana', 'mini-16'].includes(b.id)
  add(wheel(rear, rr, geo.tire, b.spokes, mats, { deep: b.deepRims, disc: b.discRear, rotor }))
  add(wheel(front, fr, geo.tire, b.spokes, mats, { deep: b.deepRims, rotor }))

  // ---- guardabarros y parrilla
  if (b.fenders) {
    for (const [p, r, start, len] of [[rear, rr, Math.PI * 0.15, Math.PI * 0.9], [front, fr, Math.PI * 0.05, Math.PI * 0.75]] as const) {
      const f = new THREE.Mesh(new THREE.TorusGeometry(r + 0.025, 0.012, 6, 48, len), mats.frame)
      f.scale.z = Math.max(1.6, geo.tire / 0.012)
      f.position.copy(p)
      f.rotation.z = start
      add(f)
    }
  }
  if (b.rack) {
    const y = rr + 0.1
    for (const s of [-1, 1]) {
      add(rod(V(rear.x - 0.12, y, s * 0.07), V(seatTop.x - 0.02, y + 0.02, s * 0.07), 0.006, mats.dark))
      add(rod(V(rear.x - 0.08, y, s * 0.07), V(rear.x, rear.y, s * 0.065), 0.006, mats.dark))
    }
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.3), mats.accent)
    basket.position.set(front.x + 0.02, headTop.y - 0.05, 0)
    if (b.id === 'urbana') add(basket)
  }

  root.position.x = -(rear.x + front.x) / 2
  const holder = new THREE.Group()
  holder.add(root)
  return holder
}

/** Bici procedimental lista para la escena, a la misma escala que el modelo principal. */
export function ProcBike({ bike, mats, scale = 1.33 }: { bike: Bike; mats: BikeMaterials; scale?: number }) {
  const obj = useMemo(() => buildBike(bike, mats), [bike, mats])
  useEffect(() => () => obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose()), [obj])
  return <primitive object={obj} scale={scale} />
}
